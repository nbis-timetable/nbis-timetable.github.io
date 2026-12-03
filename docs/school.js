import {curriculumSubject} from './public-schema.js';
import {icon} from './icons.js';
import {CLASSES,DAYS,classDay,schoolClock,live} from './public-model.js';
import {publicSubjects,validatePublic} from './public-schema.js';
import {$,control,esc,prefs,savePrefs,T,dayLabel,category,tone,iconText,btn,options,label,modal,close,toast,bind} from './ui.js';


let v, selectedDay=Math.min(schoolClock().day,4);
if(schoolClock().day>4)selectedDay=0;
const school=()=>T('New Beginning International School','Шинэ эхлэл олон улсын сургууль');
const suffix=()=>T('Term '+v.term,v.term+'-р улирал');
const catDot=c=>'<i aria-hidden="true" class="dot '+tone(c)+'"></i>';
const settingIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><path d="M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg>';
const clockIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>';
const printIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><path d="M7 8V3h10v5M7 16H4V8h16v8h-3M7 13h10v8H7z"/><path d="M16 10h2"/></svg>';
const stateLabel=t=>({lunch:T('LUNCH BREAK','ҮДИЙН ЗАВСАРЛАГА'),free:T('Free Period','Сул цаг'),end:T('End of Class','Хичээл дууссан'),review:T('Needs verification','Нягтлах шаардлагатай'),break:T('Break','Завсарлага'),weekend:T('No school today','Өнөөдөр хичээлгүй'),before:T('Before school','Хичээл эхлээгүй')}[t]||'');
const subject=name=>T(name,publicSubjects[name]||name);
const lessonName=c=>['CT','ASC','Mentoring'].includes(c.category)?category(c.category):curriculumSubject(c.category,subject(c.subject));
function lessonNames(slot){return [...new Set(slot.lessons.map(lessonName))].join(' / ')}
function header(){
  $('bar').innerHTML='<div class="shell nav"><a id="brand" href="#schedule"><img src="./assets/brand.svg" alt="">Classframe</a><nav aria-label="'+T('Main navigation','Үндсэн цэс')+'">'+
    '<span class="navlink on">'+iconText('calendar',T('Timetable','Хуваарь'))+'</span><button id="libraryNav" class="navlink">'+iconText('book',T('My timetables','Миний хуваарь'))+'</button></nav>'+
    '<button class="btn settings" id="settings" aria-label="'+T('Settings','Тохиргоо')+'">'+settingIcon+'<span>'+T('Settings','Тохиргоо')+'</span></button></div>';
  bind('libraryNav',()=>location.assign('?library'));bind('settings',settings);bind('brand',()=>window.scrollTo(0,0));
  $('footer').innerHTML='<span>'+school()+'</span><span>'+T('Asia/Ulaanbaatar · UTC+8','Ази/Улаанбаатар · UTC+8')+'</span>';
}
let loading=false,lastPayload='';
async function refresh(){
  if(loading)return;
  loading=true;
  try{
    const response=await fetch('./timetable.json',{cache:'no-store'});
    if(!response.ok)throw Error();
    const text=await response.text();
    if(text!==lastPayload){
      const next=validatePublic(JSON.parse(text));
      v=next;lastPayload=text;
      if(document.querySelector('dialog').open)close();
      header();schedule();
    }
  }catch{
    if(!v){$('main').textContent=T('Timetable unavailable. Retrying in one minute.','Хуваарийг ачаалж чадсангүй. Нэг минутын дараа дахин оролдоно.')}
    else toast(T('Could not check for updates. Showing the last loaded timetable.','Шинэчлэл шалгаж чадсангүй. Сүүлд ачаалсан хуваарийг харуулж байна.'));
  }finally{loading=false}
}
function duration(minutes){
  if(minutes===null)return '';
  const h=Math.floor(minutes/60),m=minutes%60;
  return h?(h+T('h','ц')+(m?' '+m+T('m','м'):'')):m+T(' min',' мин');
}
function statusBar(s){
  const now=s.type==='lesson'?lessonNames(s.current):stateLabel(s.type);

  const date=new Intl.DateTimeFormat(prefs.lang==='mn'?'mn-MN':'en-GB',{timeZone:'Asia/Ulaanbaatar',day:'numeric',month:'short'}).format(new Date());
  return '<div class="nowpart"><span class="eyeline">'+clockIcon+T('School time','Сургуулийн цаг')+'</span><strong class="clock">'+esc(s.time)+'</strong><small>'+dayLabel(s.day)+' · '+esc(date)+'</small></div>'+
  '<div class="nowpart"><span class="eyeline"><i class="statuslight"></i>'+T('Right now','Одоо')+'</span><strong>'+esc(now)+'</strong><small>'+esc([s.remaining!==null?duration(s.remaining)+T(' remaining',' үлдсэн'):s.type==='weekend'?T('Weekend','Амралтын өдөр'):T('Ulaanbaatar time','Улаанбаатарын цагаар')].filter(Boolean).join(' · '))+'</small></div>'+
  '<div class="nowpart"><span class="eyeline">'+icon('right')+T('Next lesson','Дараагийн хичээл')+'</span><strong>'+esc(s.next?lessonNames(s.next):'—')+'</strong><small>'+esc(s.next?[dayLabel(s.nextDay),s.next.start,T('in ','')+duration(s.untilNext)+T('',' дараа')].join(' · '):T('No confirmed lesson','Баталгаажсан хичээл алга'))+'</small></div>';
}
function schedule(){
  $('main').onclick=null;
  const weekly=prefs.view==='weekly';
  $('main').innerHTML='<div class="intro"><div><div class="schoolname">'+icon('cap')+school()+'</div><h1>'+T('Class '+esc(prefs.klass)+' timetable',esc(prefs.klass)+' ангийн хуваарь')+'</h1><div class="meta">'+icon('calendar')+esc(v.year)+' <i></i> '+esc(suffix())+' <i></i> '+T('Edition ','Хувилбар ')+esc(v.edition.slice(0,8))+'</div></div><div class="introactions">'+
  btn('newTimetable',T('Create timetable','Хуваарь үүсгэх'),'plus',true)+label(T('Class','Анги'),'<select id="classSelect">'+options(CLASSES,prefs.klass,x=>T('Class ','Анги ')+x)+'</select>')+
  '<button class="btn print" id="print">'+printIcon+T('Print','Хэвлэх')+'</button></div></div><section class="now" id="now" aria-label="'+T('Current school status','Одоогийн төлөв')+'"></section>'+
  '<section class="sheet"><div class="sheethead"><h2>'+T(weekly?'Weekly schedule':'Daily schedule',weekly?'Долоо хоногийн хуваарь':'Өдрийн хуваарь')+'</h2><div class="tools"><div class="switch"><button id="weekly" aria-pressed="'+weekly+'">'+iconText('calendar',T('Week','Долоо хоног'))+'</button><button id="daily" aria-pressed="'+!weekly+'">'+iconText('layout',T('Day','Өдөр'))+'</button></div>'+btn('today',T('Today','Өнөөдөр'))+'</div></div><div id="dayTabs"></div><div class="scroll" id="grid"></div></section><div class="legend" id="legend"></div>';
  $('classSelect').onchange=e=>{prefs.klass=control('classSelect').value;savePrefs();schedule()};
  for(const id of ['weekly','daily'])bind(id,()=>{prefs.view=id;savePrefs();schedule()});
  bind('today',()=>{const s=schoolClock();if(s.day>4){toast(T('No school today. Showing Monday.','Өнөөдөр амралтын өдөр. Даваа гарагийг харуулав.'));selectedDay=0}else selectedDay=s.day;prefs.view='daily';savePrefs();schedule()});
  bind('newTimetable',()=>location.assign('?new'));bind('print',()=>window.print());
  if(!weekly){$('dayTabs').innerHTML='<div class="daytabs">'+DAYS.map((_,i)=>'<button data-day="'+i+'" aria-label="'+dayLabel(i)+'" aria-pressed="'+(i===selectedDay)+'"><span class="daylong">'+dayLabel(i)+'</span><span class="dayshort">'+dayLabel(i).slice(0,3)+'</span></button>').join('')+'</div>';$('dayTabs').onclick=e=>{const b=e.target instanceof Element && e.target.closest('[data-day]');if(b instanceof HTMLButtonElement){selectedDay=Number(b.dataset.day);schedule()}}}
  const status=live(v,prefs.klass);
  renderGrid();
  updateTime(status);
}
function slotCell(slot,day,variant){
  if(!slot)return '<td class="off">—</td>';
  let content='';
  if(slot.type==='lesson'){
    const groups=new Map();
    for(const lesson of slot.lessons){
      const key=JSON.stringify([lessonName(lesson),lesson.category,lesson.subject]);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(lesson);
    }
    const visible=[...groups.values()];
    content=visible.map(group=>{const c=group[0];return '<span class="entry">'+(prefs.category?catDot(c.category):'')+'<span><b>'+esc(lessonName(c))+'</b>'+(group.length>1?'<small>'+group.length+T(' groups',' бүлэг')+'</small>':'')+
      (prefs.category?'<small>'+esc(category(c.category))+'</small>':'')+'</span></span>'}).join('');
  }else content='<span class="state">'+esc(stateLabel(slot.type))+'</span>';
  if(slot.uncertain&&slot.type==='lesson')content+='<small class="flag">'+stateLabel('review')+'</small>';
  if(slot.type==='lunch'&&slot.uncertain)content+='<small class="flag">'+T('Conflicting entry','Давхардсан бичлэг')+'</small>';
  if(variant && slot.type!=='end')content+='<small class="variant">'+esc(slot.start+'–'+slot.end)+'</small>';
  const interactive=slot.lessons.length||slot.uncertain||slot.type==='review';
  return '<td data-days="'+day+'" class="type-'+slot.type+'">'+(interactive?'<button class="lessonbtn" data-cell="'+day+'" data-period="'+esc(slot.id)+'">'+content+'</button>':content)+'</td>';
}
let highlightedDay, highlightedPeriod;
function updateTime(s){
  if(!v||!$('now'))return;
  s ??= live(v,prefs.klass);
  $('now').innerHTML=statusBar(s);
  if(s.day===highlightedDay && s.current?.id===highlightedPeriod)return;
  highlightedDay=s.day;
  highlightedPeriod=s.current?.id;
  const grid=$('grid');
  for(const heading of grid.querySelectorAll('[data-heading-day]')){
    const today=Number(heading.dataset.headingDay)===s.day;
    heading.classList.toggle('currentday',today);
    heading.querySelector('.todaydot').hidden=!today;
  }
  for(const cell of grid.querySelectorAll('td[data-days]')){
    const active=cell.parentElement.dataset.period===highlightedPeriod &&
      cell.dataset.days.split(',').includes(String(s.day));
    cell.classList.toggle('activecell',active);
  }
}
function renderGrid(){
  highlightedDay=undefined;
  const daily=prefs.view==='daily';
  const days=daily?[selectedDay]:[0,1,2,3,4], slots=days.map(d=>classDay(v,d,prefs.klass));
  const ids=[...new Set(slots.flatMap(arr=>arr.map(p=>p.id)))].sort((a,b)=>slots.flat().find(p=>p.id===a).start.localeCompare(slots.flat().find(p=>p.id===b).start));
  const headings='<th scope="col">'+T('Time','Цаг')+'</th>'+days.map(i=>'<th scope="col" data-heading-day="'+i+'">'+dayLabel(i)+' <i class="todaydot" hidden></i></th>').join('');
  const periods=ids.map(id=>({id, byDay:slots.map(arr=>arr.find(p=>p.id===id))}));
  const lastScheduled=periods.findLastIndex(({byDay})=>!byDay.every(p=>p?.type==='end'));
  const rows=periods.slice(0,lastScheduled+2).map(({id,byDay})=>{
    const times=byDay.filter(Boolean).map(p=>p.start+'–'+p.end);
    const typical=times.slice().sort((a,b)=>times.filter(t=>t===b).length-times.filter(t=>t===a).length)[0];
    const lunch=byDay.every(p=>p?.type==='lunch'&&!p.lessons.length&&!p.uncertain)&&new Set(times).size===1;
    return '<tr data-period="'+esc(id)+'" class="'+(lunch?'lunchrow':'')+'"><th scope="row"><small>'+T('Period ','Цаг ')+esc(daily?(v.days[selectedDay].periods.find(p=>p.id===id)?.label||id):id)+'</small>'+esc(typical)+'</th>'+
    (lunch?'<td data-days="'+days.join(',')+'" class="type-lunch" colspan="'+days.length+'">'+stateLabel('lunch')+'</td>':byDay.map((p,i)=>slotCell(p,days[i],p&&typical!==p.start+'–'+p.end)).join(''))+'</tr>';
  });
  $('grid').innerHTML='<table class="schedule '+(daily?'day':'week')+'"><thead><tr>'+headings+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
  $('grid').onclick=e=>{const b=e.target instanceof Element && e.target.closest('[data-cell]');if(b instanceof HTMLButtonElement)details(+b.dataset.cell,b.dataset.period)};
  const cats=[...new Set(slots.flat().flatMap(p=>p.lessons.map(c=>c.category)))];
  $('legend').hidden=!prefs.category;
  $('legend').innerHTML=cats.map(c=>'<span>'+catDot(c)+esc(category(c))+'</span>').join('');
}
function details(day,id){
  const slot=classDay(v,day,prefs.klass).find(p=>p.id===id);
  const evidence=slot.lessons.map(c=>'<article class="detail"><span class="key">'+catDot(c.category)+esc(category(c.category))+'</span><h3>'+esc(lessonName(c))+'</h3><dl>'+
    [[T('Subject','Хичээл'),curriculumSubject(c.category,subject(c.subject))],[T('Classes','Ангиуд'),c.classes.join(' + ')],[T('Verification','Нягтлалт'),T('Verified','Нягталсан')]].map(([k,val])=>'<dt>'+esc(k)+'</dt><dd>'+esc(val)+'</dd>').join('')+'</dl></article>').join('');
  modal(dayLabel(day)+' · '+T('Period ','Цаг ')+id,'<p>'+esc(slot.start+'–'+slot.end)+' · '+esc(prefs.klass)+'</p>'+(slot.type==='lunch'&&slot.uncertain?'<p class="notice">'+T('Lunch takes priority. Review the conflicting source assignment.','Үдийн завсарлага давуу. Давхардсан бичлэгийг нягтална уу.')+'</p>':'')+evidence+(slot.uncertain?'<p class="notice">'+T('Some assignments still need verification.','Зарим хичээлийг нягтлах шаардлагатай.')+'</p>':''));
}
function settings(){
  const field=(key,title,values,labels)=>label(title,'<select id="pref-'+key+'">'+options(values,prefs[key],x=>labels[values.indexOf(x)])+'</select>');
  modal(T('Display settings','Харагдацын тохиргоо'),'<div class="formgrid">'+field('lang',T('Language','Хэл'),['en','mn'],['English','Монгол'])+
    field('theme',T('Appearance','Өнгөний горим'),['system','light','dark'],[T('System','Систем'),T('Light','Цайвар'),T('Dark','Бараан')])+
    field('view',T('Timetable view','Хуваарийн харагдац'),['weekly','daily'],[T('Weekly','Долоо хоног'),T('Daily','Өдөр')])+'</div><h3>'+T('Lesson details','Хичээлийн мэдээлэл')+'</h3>'+
    [['category',T('Curriculum categories','Хөтөлбөрийн ангилал')]].map(([key,name])=>'<label class="check"><input type="checkbox" id="pref-'+key+'" '+(prefs[key]?'checked':'')+'> '+name+'</label>').join('')+'<div class="actions">'+btn('apply',T('Save settings','Хадгалах'),'check',true)+'</div>');
  bind('apply',async()=>{for(const key of ['lang','theme','view'])prefs[key]=control('pref-'+key).value;for(const key of ['category'])prefs[key]=/** @type {HTMLInputElement} */($('pref-'+key)).checked;savePrefs();close();header();schedule()});
}
$('close').onclick=close;
document.addEventListener('visibilitychange',()=>{if(!document.hidden){refresh();updateTime()}});
window.addEventListener('online',refresh);
savePrefs();header();refresh();
setInterval(()=>{if(!document.hidden)refresh()},60000);
setInterval(updateTime,30000);
