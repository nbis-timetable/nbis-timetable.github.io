// Weekdays are Monday = 0 through Sunday = 6. Timetable days are stored in
// profile order, so a short or non-contiguous week needs no dummy entries.
export const NBIS = {
  name:'New Beginning International School',
  nameMn:'Шинэ эхлэл олон улсын сургууль',
  timeZone:'Asia/Ulaanbaatar',
  classes:Array.from({length:7},(_,i)=>[i+6+'A',i+6+'B']).flat(),
  weekdays:[0,1,2,3,4],
  periods:[
    ['1','08:00','08:40'], ['2','08:45','09:25'], ['3','09:30','10:10'],
    ['4','10:20','11:00'], ['5','11:05','11:45'], ['6','11:50','12:30'],
    ['6-2','12:15','12:55'], ['7','13:00','13:40'], ['8','13:45','14:25'],
    ['9','14:30','15:10'], ['10','15:15','15:55'], ['11','16:00','16:40']
  ].map(([id,start,end])=>({id,start,end})),
  lunch:{'9A':'6-2'}
};

export const validTime = s=>typeof s==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
export const validLabel = s=>typeof s==='string' && s===s.trim() &&
  /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{0,31}$/u.test(s) && !Object.hasOwn(Object.prototype,s);
const validName = s=>typeof s==='string' && s===s.trim() && s.length>0 && s.length<=100 &&
  !/[\p{Cc}<>]/u.test(s);
export const exactFields = (obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
  Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));

export function validateProfile(p) {
  if(!exactFields(p,['name','nameMn','timeZone','classes','weekdays','periods','lunch']) ||
     !validName(p.name) || !(p.nameMn==='' || validName(p.nameMn)))throw Error('Invalid school name or fields.');
  if(typeof p.timeZone!=='string' || !/^[A-Za-z][A-Za-z0-9_+\/-]{0,79}$/.test(p.timeZone))
    throw Error('Invalid time zone.');
  new Intl.DateTimeFormat('en',{timeZone:p.timeZone});
  if(!Array.isArray(p.classes) || !p.classes.length || p.classes.length>200 ||
     !p.classes.every(validLabel) || new Set(p.classes.map(c=>c.normalize().toUpperCase())).size!==p.classes.length)
    throw Error('Enter unique class names.');
  if(!Array.isArray(p.weekdays) || !p.weekdays.length ||
     !p.weekdays.every((day,i)=>Number.isInteger(day) && day>=0 && day<=6 && (!i || day>p.weekdays[i-1])))
    throw Error('Choose school days in calendar order.');
  if(!Array.isArray(p.periods) || !p.periods.length || p.periods.length>50)
    throw Error('Enter 1 to 50 periods.');
  const ids=new Set();
  for(const period of p.periods){
    if(!exactFields(period,['id','start','end']) || !validLabel(period.id) || ids.has(period.id) ||
       !validTime(period.start) || !validTime(period.end) || period.start>=period.end)
      throw Error('Check period IDs and times.');
    ids.add(period.id);
  }
  if(!p.lunch || typeof p.lunch!=='object' || Array.isArray(p.lunch) ||
     Object.entries(p.lunch).some(([klass,id])=>!p.classes.includes(klass)||!ids.has(id)))
    throw Error('Each lunch must use a configured class and period.');
  return p;
}

// A local format describes a personal document only. It conveys no school
// membership and never contains an account ID or shared timetable.
export const profileFor = version=>version?.schema===3 ? version.profile : NBIS;
export function dayIndex(profile,weekday){
  const index=profile.weekdays.findIndex(d=>d>=weekday);
  return index<0?0:index;
}
