import {liveForDay} from './clock.js';
export {schoolClock,minute} from './clock.js';
import { clockTime, weekdays } from './timetable.js';
import {NBIS,profileFor,validateProfile,validTime} from './profile.js';

export const DAYS = NBIS.weekdays.map(i=>weekdays[i]);
export const CLASSES = NBIS.classes;
export const CATEGORIES = ['Standard', 'Checkpoint', 'IGCSE', 'AS & A Level', 'ASC', 'CT', 'Mentoring', 'Meeting', 'ЭМ', 'Other', 'Needs verification'];
export const BASE = NBIS.periods;
/** @returns {string} */
export const uid = () => crypto.randomUUID();
export const clone = value => structuredClone(value);
export function newVersion(profile=NBIS) {
  const now = new Date().toISOString();
  const format=profile===NBIS ? {schema:2} : {schema:3,profile:clone(validateProfile(profile))};
  return {...format, id:uid(), name:'', year:'', term:'', created:now, modified:now, revision:0,
    teachers:[], confirmed:false, teacherSource:null, verification:'review', photos:{},
    days:profile.weekdays.map(()=>({periods:clone(profile.periods), cells:[], scanned:false, reviewed:false})),
    lunch:clone(profile.lunch)};
}
const classCode = /^(1[012]|[6-9])(AB|A\/B|A|B)(\d{1,4}|NE|ПЕ|РЕ|PE)?(CT)?$/u;
// The bilingual recognizer can mix alphabets in a single label. Only
// normalize a complete timetable code, never a teacher name or arbitrary text.
export function timetableCode(raw) {
  const compact = String(raw ?? '').normalize('NFKC').toUpperCase()
    .replace(/[\s\u00ad\u200b-\u200d\ufeff]/gu,'').replace(/[⁄∕]/gu,'/')
    .replace(/А/gu,'A').replace(/В/gu,'B').replace(/С/gu,'C').replace(/Т/gu,'T');
  return classCode.test(compact) || /^ASC\d*$/u.test(compact) ? compact : '';
}
// Build once for a scanned sheet, since a custom grid can contain 9,000 cells.
// Normalize OCR spacing only when the result is unambiguous in this school.
// Match visually identical Cyrillic/Latin capitals only inside a configured
// class label. Never apply these substitutions to names or free-form notes.
const lookalikes={А:'A',В:'B',С:'C',Е:'E',Н:'H',К:'K',М:'M',О:'O',Р:'P',Т:'T',Х:'X'};
const compactLabel=value=>value.replace(/\s/gu,'').replace(/[‐‑‒–—−]/gu,'-')
  .replace(/[АВСЕНКМОРТХ]/gu,c=>lookalikes[c]);
export function classLookup(profile){
  const exact=new Map(),normalized=new Map(),compact=new Map(),lengths=new Set();
  const key=value=>value.normalize('NFKC').toUpperCase().replace(/[\u200b\ufeff]/gu,'').replace(/\s+/gu,' ').trim();
  for(const name of profile.classes){
    const label=key(name);
    exact.set(name.normalize().toUpperCase(),name);
    normalized.set(label,normalized.has(label)?null:name);
    const short=compactLabel(label);
    compact.set(short,compact.has(short)?null:name);
    lengths.add(short.length);
  }
  return {
    match(part){
      const label=key(part);
      return exact.get(part.trim().normalize().toUpperCase()) ??
        (normalized.has(label)?normalized.get(label):compact.get(compactLabel(label)));
    },
    fits:part=>lengths.has(compactLabel(key(part)).length)
  };
}
export function parseRaw(raw,profile=NBIS,lookup) {
  if(!String(raw??'').trim())return {classes:[],room:'',ct:false};
  if(profile!==NBIS){
    const matches=String(raw).split(/[,，+&/]/u).map((lookup??classLookup(profile)).match);
    if(matches.includes(null))return {classes:[],room:'',ct:false};
    if(matches.every(Boolean) && new Set(matches).size===matches.length)
      return {classes:matches,room:'',ct:false};
  }
  const compact = timetableCode(raw);
  const match = compact.match(classCode);
  if (!match) return {classes:[], room:profile===NBIS?compact.match(/^ASC(\d+)$/)?.[1] || '':'', ct:false};
  const [ , grade, group, room, ct] = match;
  const classes=(group.length===1?[group]:['A','B']).map(s=>profile.classes.find(k=>k.toUpperCase()===grade+s));
  if(classes.some(k=>!k))return {classes:[],room:'',ct:false};
  return {classes, room:room ?? '', ct:!!ct};
}
export function makeCell(v, row, period, raw='', category='Standard', status='verified', lookup) {
  const read = parseRaw(raw,profileFor(v),lookup);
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
  if(!Number.isInteger(day) || !v.days[day])throw Error('Choose a scheduled day.');
  const periods = (result.periods || v.days[day].periods).map(p=>({...p,id:String(p.id)}));
  const rows = new Set(v.teachers.map(t=>t.row)), ids = new Set(periods.map(p=>p.id));
  if(ids.size!==periods.length || v.schema===3 && periods.some(p=>!v.profile.periods.some(q=>q.id===p.id)))
    throw Error('Check the period IDs against the timetable format.');
  const seen = new Set();
  const lookup=v.schema===3?classLookup(v.profile):undefined;
  const cells = result.cells.map(c=>{
    if (!rows.has(c.row) || !ids.has(String(c.period))) throw Error('Scan contains an unknown teacher row or period.');
    const key = c.row + '/' + c.period;
    if (seen.has(key)) throw Error('Scan contains a duplicate grid position.');
    seen.add(key);
    const category = CATEGORIES.includes(c.category) ? c.category : 'Needs verification';
    const created = makeCell(v,c.row,String(c.period),String(c.raw||''),category,c.status==='verified' && category!=='Needs verification'?'verified':'review',lookup);
    return {...created, confidence:c.confidence ?? null, geometry:c.geometry ?? c.bounds ?? null, scan:c};
  });
  if (!periods.length || seen.size !== v.teachers.length*periods.length) throw Error('Grid is incomplete. Check the selected bounds and try again.');
  v.days[day]={periods, cells, scanned:true, reviewed:false, calibration:result.geometry ?? result.calibration ?? null};
}
export function validateVersion(v) {
  const fail = msg=>{throw Error(msg)};
  const profile=v?.schema===3?validateProfile(v.profile):NBIS;
  const configured=new Set(profile.periods.map(p=>p.id));
  if (!v || ![2,3].includes(v.schema) || typeof v.id!=='string' || !v.id || !v.confirmed || !v.teacherSource ||
      ![v.name,v.year,v.term].every(s=>typeof s==='string' && s.trim()) ||
      !Array.isArray(v.teachers) || !v.teachers.length || !Array.isArray(v.days) || v.days.length!==profile.weekdays.length)
    fail('Incomplete timetable or unsupported backup format.');
  if (![v.created,v.modified].every(date=>typeof date==='string' && Number.isFinite(Date.parse(date)))) fail('Invalid timetable date.');
  const rows = new Set(v.teachers.map(t=>t.row));
  if (rows.size!==v.teachers.length || v.teachers.some(t=>t.versionId!==v.id || !Number.isInteger(t.row) || t.row<1 || !t.name?.trim() || !t.subject?.trim())) fail('Invalid teacher database.');
  if (!v.lunch || typeof v.lunch!=='object' || Array.isArray(v.lunch) ||
      Object.entries(v.lunch).some(([k,p])=>!profile.classes.includes(k)||typeof p!=='string'||v.schema===3&&!configured.has(p))) fail('Invalid class lunch settings.');
  const allIds = new Set();
  for (const d of v.days) {
    if (!d.scanned || !d.reviewed || !Array.isArray(d.periods) || !d.periods.length || !Array.isArray(d.cells)) fail('Scan and review all scheduled days before saving.');
    const periods = new Set(d.periods.map(p=>p.id));
    const time=v.schema===3?validTime:clockTime;
    if (periods.size!==d.periods.length || d.periods.some(p=>typeof p.id!=='string' || !p.id || v.schema===3&&!configured.has(p.id) || !time(p.start) || !time(p.end) || p.start>=p.end)) fail('Check the period identifiers and start and end times.');
    const coverage = new Set();
    for (const c of d.cells) {
      if (c.versionId!==v.id || !rows.has(c.row) || !periods.has(c.period) || !c.id || allIds.has(c.id) ||
          !Array.isArray(c.classes) || c.classes.some(k=>!profile.classes.includes(k)) || typeof c.raw!=='string' ||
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
  }).sort((a,b)=>a.start.localeCompare(b.start));
  const last=slots.findLastIndex(s=>s.type==='lesson' || s.type==='review');
  return slots.map((s,i)=>({...s,type:s.type==='empty'?(i>last?'end':'free'):s.type}));
}
export function live(v,klass,date=new Date()){return liveForDay(day=>classDay(v,day,klass),date,profileFor(v))}
