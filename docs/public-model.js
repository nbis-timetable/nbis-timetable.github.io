import {weekdays,liveForDay} from './clock.js';
export {schoolClock} from './clock.js';
export {CLASSES} from './public-schema.js';
export const DAYS=weekdays.slice(0,5);
function lunchPeriod(v, klass) {
  if (Object.hasOwn(v.lunch, klass)) return v.lunch[klass];
  const candidates = ['6', '6-2'].filter(id => v.days.every(day => {
    const period = day.periods.find(p => p.id === id);
    return period && !period.lessons.some(lesson => lesson.classes.includes(klass));
  }));
  return candidates.length === 1 ? candidates[0] : undefined;
}
export function classDay(v,day,klass){
  const lunch = lunchPeriod(v, klass);
  const slots=v.days[day].periods.map(p=>{
    const lessons=p.lessons.filter(l=>l.classes.includes(klass)),uncertain=p.review.includes(klass);
    const type=lunch===p.id?'lunch':lessons.length?'lesson':uncertain?'review':'empty';
    return {id:p.id,start:p.start,end:p.end,lessons,uncertain,type};
  });
  const last=slots.findLastIndex(s=>s.type==='lesson'||s.type==='review');
  return slots.map((s,i)=>({...s,type:s.type==='empty'?(i>last?'end':'free'):s.type}));
}
export function live(v,klass,date=new Date()){return liveForDay(day=>classDay(v,day,klass),date)}
