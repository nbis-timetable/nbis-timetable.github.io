import {NBIS} from './profile.js';
import {weekdays} from './timetable.js';
export {weekdays};

export function schoolClock(date=new Date(),profile=NBIS) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:profile.timeZone,weekday:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
  return {day:weekdays.indexOf(parts.weekday),time:parts.hour+':'+parts.minute,minute:+parts.hour*60 + +parts.minute};
}
export const minute=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5));

// If a school observes daylight saving time, a local day can differ from
// 1440 minutes. Resolve the target offset at the next bell.
function elapsed(date,wallMinutes,timeZone){
  const format=new Intl.DateTimeFormat('en',{timeZone,timeZoneName:'longOffset'});
  const offset=at=>{
    const zone=format.formatToParts(at).find(p=>p.type==='timeZoneName').value;
    const m=/GMT([+-])(\d{2}):(\d{2})/.exec(zone);
    return m?(m[1]==='-'?-1:1)*(Number(m[2])*60+Number(m[3])):0;
  };
  const start=offset(date);
  let result=wallMinutes;
  for(let i=0;i<2;i++){
    const next=wallMinutes+start-offset(new Date(date.getTime()+result*60000));
    if(result===next)break;
    result=next;
  }
  return result;
}

export function liveForDay(getDay,date=new Date(),profile=NBIS) {
  const clock=schoolClock(date,profile),index=profile.weekdays.indexOf(clock.day);
  const slots=index<0?[]:getDay(index);
  const active=slots.filter(s=>minute(s.start)<=clock.minute && clock.minute<minute(s.end));
  const current=active.find(s=>s.type==='lunch') || active.find(s=>s.type==='lesson') || active.find(s=>s.type==='review');
  let next=null,nextDay=null,untilNext=null;
  for(let ahead=0;ahead<=7 && !next;ahead++){
    const day=(clock.day+ahead)%7,slotIndex=profile.weekdays.indexOf(day);
    if(slotIndex<0)continue;
    next=getDay(slotIndex).filter(s=>s.type==='lesson' && (ahead>0 || minute(s.start)>clock.minute))
      .sort((a,b)=>a.start.localeCompare(b.start))[0];
    if(next){
      nextDay=day;
      untilNext=elapsed(date,ahead*1440+minute(next.start)-clock.minute,profile.timeZone);
    }
  }
  const hasLater=slots.some(s=>['lesson','lunch','review'].includes(s.type) && minute(s.start)>clock.minute);
  const type=index<0?'weekend':current?.type || (!hasLater?'end':clock.time<slots[0].start?'before':'break');
  const remaining=current?minute(current.end)-clock.minute:null;
  return {...clock,type,current,next,nextDay,untilNext,remaining};
}
