import {liveForDay} from './clock.js';
export {schoolClock,minute} from './clock.js';
import { clockTime, weekdays } from './timetable.js';

export const DAYS = weekdays.slice(0, 5);
export const CLASSES = Array.from({ length: 7 }, (_, i) => [i + 6 + 'A', i + 6 + 'B']).flat();
export const CATEGORIES = ['Standard', 'Checkpoint', 'IGCSE', 'AS & A Level', 'ASC', 'CT', 'Mentoring', 'Meeting', 'ЭМ', 'Other', 'Needs verification'];
export const BASE = [
  ['1','08:00','08:40'], ['2','08:45','09:25'], ['3','09:30','10:10'],
  ['4','10:20','11:00'], ['5','11:05','11:45'], ['6','11:50','12:30'],
  ['6-2','12:15','12:55'], ['7','13:00','13:40'], ['8','13:45','14:25'],
  ['9','14:30','15:10'], ['10','15:15','15:55'], ['11','16:00','16:40']
].map(([id,start,end])=>({id,start,end}));
/** @returns {string} */
export const uid = () => crypto.randomUUID();
export const clone = value => structuredClone(value);
export function newVersion() {
  const now = new Date().toISOString();
  return {schema:2, id:uid(), name:'', year:'', term:'', created:now, modified:now, revision:0,
    teachers:[], confirmed:false, teacherSource:null, verification:'review', photos:{},
    days:DAYS.map(()=>({periods:clone(BASE), cells:[], scanned:false, reviewed:false})),
    lunch:{'9A':'6-2'}};
}
export function parseRaw(raw) {
  const compact = String(raw ?? '').trim().toUpperCase().replace(/\s+/g,'');
  const match = compact.match(/^(1[012]|[6-9])(AB|A\/B|A|B)(\d{1,4}|NE|ПЕ|РЕ|PE)?(CT)?$/u);
  if (!match) return {classes:[], room:compact.match(/^ASC(\d+)$/)?.[1] || '', ct:false};
  const [ , grade, group, room, ct] = match;
  return {classes:(group.length===1?[group]:['A','B']).map(s=>grade+s), room:room ?? '', ct:!!ct};
}
export function makeCell(v, row, period, raw='', category='Standard', status='verified') {
  const read = parseRaw(raw);
  return {id:uid(), versionId:v.id, row, period, raw, original:raw, classes:read.classes,
    room:read.room, category:read.ct?'CT':category, status};
}
export function confirmTeachers(v) {
  if (!v.teacherSource || !v.teachers.length) throw Error('Upload the teacher information photo first.');
  const rows = new Set();
  for (const [index, t] of v.teachers.entries()) {
    if (!Number.isInteger(t.row) || t.row < 1)
      throw Error(`Teacher entry ${index + 1}: enter the printed row number (1 or higher).`);
    if (rows.has(t.row))
      throw Error(`Teacher entry ${index + 1}: row number ${t.row} is already used. Check the printed row number.`);
    if (!t.name.trim()) throw Error(`Row ${t.row}: enter the teacher’s name.`);
    if (!t.subject.trim()) throw Error(`Row ${t.row}: enter the subject. Teachers can share a subject.`);
    if (t.versionId !== v.id) throw Error('Teacher belongs to a different version.');
    rows.add(t.row);
  }
  if (v.days.some(d=>d.cells.some(c=>!rows.has(c.row)))) throw Error('Existing cells reference a missing teacher row. Restore its row number or rescan the weekday.');
  for (const t of v.teachers) t.status = 'verified';
  v.confirmed = true;
}
export function setDayScan(v, day, result) {
  if (!v.confirmed || !v.teacherSource) throw Error('Confirm this version’s teacher database before scanning weekdays.');
  const periods = (result.periods || v.days[day].periods).map(p=>({...p,id:String(p.id)}));
  const rows = new Set(v.teachers.map(t=>t.row)), ids = new Set(periods.map(p=>p.id));
  const seen = new Set();
  const cells = result.cells.map(c=>{
    if (!rows.has(c.row) || !ids.has(String(c.period))) throw Error('Scan contains an unknown teacher row or period.');
    const key = c.row + '/' + c.period;
    if (seen.has(key)) throw Error('Scan contains a duplicate grid position.');
    seen.add(key);
    const category = CATEGORIES.includes(c.category) ? c.category : 'Needs verification';
    const created = makeCell(v,c.row,String(c.period),String(c.raw||''),category,c.status==='verified' && category!=='Needs verification'?'verified':'review');
    return {...created, confidence:c.confidence ?? null, geometry:c.geometry ?? c.bounds ?? null, scan:c};
  });
  if (!periods.length || seen.size !== v.teachers.length*periods.length) throw Error('Grid is incomplete. Check the selected bounds and try again.');
  v.days[day]={periods, cells, scanned:true, reviewed:false, calibration:result.geometry ?? result.calibration ?? null};
}
export function validateVersion(v) {
  const fail = msg=>{throw Error(msg)};
  if (!v || v.schema!==2 || typeof v.id!=='string' || !v.id || !v.confirmed || !v.teacherSource ||
      ![v.name,v.year,v.term].every(s=>typeof s==='string' && s.trim()) ||
      !Array.isArray(v.teachers) || !v.teachers.length || !Array.isArray(v.days) || v.days.length!==5)
    fail('Incomplete timetable or unsupported backup format.');
  if (![v.created,v.modified].every(date=>typeof date==='string' && Number.isFinite(Date.parse(date)))) fail('Invalid timetable date.');
  const rows = new Set(v.teachers.map(t=>t.row));
  if (rows.size!==v.teachers.length || v.teachers.some(t=>t.versionId!==v.id || !Number.isInteger(t.row) || t.row<1 || !t.name?.trim() || !t.subject?.trim())) fail('Invalid teacher database.');
  if (!v.lunch || Object.entries(v.lunch).some(([k,p])=>!CLASSES.includes(k)||typeof p!=='string')) fail('Invalid class lunch settings.');
  const allIds = new Set();
  for (const d of v.days) {
    if (!d.scanned || !d.reviewed || !Array.isArray(d.periods) || !d.periods.length || !Array.isArray(d.cells)) fail('Scan and review all five weekdays before saving.');
    const periods = new Set(d.periods.map(p=>p.id));
    if (periods.size!==d.periods.length || d.periods.some(p=>typeof p.id!=='string' || !p.id || !clockTime(p.start) || !clockTime(p.end) || p.start>=p.end)) fail('Check the period identifiers and start and end times.');
    const coverage = new Set();
    for (const c of d.cells) {
      if (c.versionId!==v.id || !rows.has(c.row) || !periods.has(c.period) || !c.id || allIds.has(c.id) ||
          !Array.isArray(c.classes) || c.classes.some(k=>!CLASSES.includes(k)) || typeof c.raw!=='string' ||
          !['verified','review'].includes(c.status) || !CATEGORIES.includes(c.category)) fail('A lesson contains invalid data or belongs to a different version.');
      allIds.add(c.id);coverage.add(c.row+'/'+c.period);
    }
    if (coverage.size!==rows.size*periods.size) fail('A teacher row or period is missing from the reviewed grid.');
  }
  return v;
}
export function needsReview(v,c) {
  return c.status!=='verified' || c.category==='Needs verification' || c.classes.some(k=>v.lunch[k]===c.period);
}
export function classDay(v, day, klass) {
  const d=v.days[day], teachers=new Map(v.teachers.map(t=>[t.row,t]));
  const slots=d.periods.map(p=>{
    const cells=d.cells.filter(c=>c.period===p.id);
    const lessons=cells.filter(c=>c.classes.includes(klass) && c.category!=='Meeting').map(c=>({...c, teacher:teachers.get(c.row), start:p.start, end:p.end, day}));
    const uncertain=!d.scanned || !d.reviewed || cells.some(c=>c.status==='review' && !c.classes.length && !['Meeting','ASC','Mentoring'].includes(c.category));
    const type=v.lunch[klass]===p.id?'lunch':lessons.length?'lesson':uncertain?'review':'empty';
    return {...p,lessons,uncertain,type};
  });
  const last=slots.findLastIndex(s=>s.type==='lesson' || s.type==='review');
  return slots.map((s,i)=>({...s,type:s.type==='empty'?(i>last?'end':'free'):s.type}));
}
export function live(v,klass,date=new Date()){return liveForDay(day=>classDay(v,day,klass),date)}
