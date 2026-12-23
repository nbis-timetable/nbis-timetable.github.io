import {loadSchoolFeed} from './school-feed.js';
import {setFeedStatus} from './offline.js';
import {curriculumSubject,publicSubjects} from './public-schema.js';
import {icon} from './icons.js';
import {classDay,live} from './public-model.js';
import {schoolTitle,zoneName,todayIndex,dayTabs,$,control,esc,prefs,savePrefs,T,dayLabel,category as categoryLabel,tone,iconText,btn,options,label,modal,close,bind} from './ui.js';
import {NBIS} from './profile.js';
import {schoolAccess} from './school-access.js';

const route=new URLSearchParams(location.search);
const privateView=route.has('school');
const directory=!privateView && route.has('schools');
const student=!privateView && !directory && route.has('student');
const local=directory||student?await import('./student-library.js'):null;
const fileId=location.hash.slice(1);
const schoolsLink=()=>'<a class="btn schoolsLink" href="?schools">'+iconText('cap',T('Schools','Сургуулиуд'))+'</a>';
let v,profile=NBIS,klass=prefs.klass,selectedDay=todayIndex(profile);
const school=()=>esc(schoolTitle(profile));
const category=value=>categoryLabel(value,profile);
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
    '<span class="navlink on">'+(directory?iconText('cap',T('Schools','Сургуулиуд')):iconText('calendar',T('Timetable','Хуваарь')))+'</span><button id="libraryNav" class="navlink">'+iconText('book',T('My timetables','Миний хуваарь'))+'</button></nav>'+
    '<button class="btn settings" id="settings" aria-label="'+T('Settings','Тохиргоо')+'">'+settingIcon+'<span>'+T('Settings','Тохиргоо')+'</span></button></div>';
  bind('libraryNav',()=>location.assign('?library'));bind('settings',settings);bind('brand',e=>{e.preventDefault();window.scrollTo(0,0)});
  $('footer').innerHTML=(directory || student&&!v || privateView&&profile===NBIS)?'':'<span>'+school()+'</span><span>'+esc(zoneName(profile))+'</span>';
}
let loading=false, lastFeed;
async function refreshPublic(){
  if(loading)return;
  loading=true;
  try{
    const next = await loadSchoolFeed(lastFeed);
    if (!next) {
      setFeedStatus(null);
      $('main').innerHTML = schoolsLink()+'<p>'+T('No saved school timetable. Connect to the internet to load it.',
        'Сургуулийн хуваарь хадгалагдаагүй байна. Интернэтэд холбогдоно уу.')+'</p>';
      return;
    }
    const changed = !lastFeed || JSON.stringify(next.data) !== JSON.stringify(lastFeed.data);
    lastFeed = next;
    setFeedStatus(next);
    if (changed) {
      v = next.data;
      if ($('dialog').open && $('modalContent').querySelector('.detail')) close();
      header();
      schedule();
    }
  } finally { loading=false; }
}
function showSchool(next,message){
  const previous=profile;
  profile=next?.profile??NBIS;
  v=next?.schedule;
  if(previous===NBIS || !next || !profile.classes.includes(klass))klass=profile.classes[0];
  if(previous.weekdays.join()!==profile.weekdays.join() || previous.timeZone!==profile.timeZone)
    selectedDay=todayIndex(profile);
  header();
  if(v){schedule();return}
  $('main').innerHTML='<section class="panel schoolMessage" role="status"><h2>'+
    (next?school():T('Private school','Хаалттай сургууль'))+'</h2><p>'+
    (next?T('No student timetable has been published yet.','Сурагчийн хуваарь хараахан нийтлэгдээгүй байна.'):
      esc(message||T('Checking school access…','Хандах эрхийг шалгаж байна…')))+'</p>'+
    (next?btn('newTimetable',T('New personal draft','Шинэ хувийн ноорог'),'plus',true):'')+
    '<a class="btn" href="?default">'+T('View public NBIS timetable','NBIS-ийн нээлттэй хуваарийг үзэх')+'</a></section>';
  if(next)bind('newTimetable',()=>access.newDraft());
}
function duration(minutes){
  if(minutes===null)return '';
  const h=Math.floor(minutes/60),m=minutes%60;
  return h?(h+T('h','ц')+(m?' '+m+T('m','м'):'')):m+T(' min',' мин');
}
function statusBar(s){
  const now=s.type==='lesson'?lessonNames(s.current):stateLabel(s.type);

  const date=new Intl.DateTimeFormat(prefs.lang==='mn'?'mn-MN':'en-GB',{timeZone:profile.timeZone,day:'numeric',month:'short'}).format(new Date());
  return '<div class="nowpart"><span class="eyeline">'+clockIcon+T('School time','Сургуулийн цаг')+'</span><strong class="clock">'+esc(s.time)+'</strong><small>'+dayLabel(s.day)+' · '+esc(date)+'</small></div>'+
  '<div class="nowpart"><span class="eyeline"><i class="statuslight"></i>'+T('Right now','Одоо')+'</span><strong>'+esc(now)+'</strong><small>'+esc([s.remaining!==null?duration(s.remaining)+T(' remaining',' үлдсэн'):profile!==NBIS?profile.timeZone:s.type==='weekend'?T('Weekend','Амралтын өдөр'):T('Ulaanbaatar time','Улаанбаатарын цагаар')].filter(Boolean).join(' · '))+'</small></div>'+
  '<div class="nowpart"><span class="eyeline">'+icon('right')+T('Next lesson','Дараагийн хичээл')+'</span><strong>'+esc(s.next?lessonNames(s.next):'—')+'</strong><small>'+esc(s.next?[dayLabel(s.nextDay),s.next.start,T('in ','')+duration(s.untilNext)+T('',' дараа')].join(' · '):T('No confirmed lesson','Баталгаажсан хичээл алга'))+'</small></div>';
}
function schedule(){
  $('main').onclick=null;
  const weekly=prefs.view==='weekly';
  const origin=student?'<span class="pill">'+(fileId==='example'?T('Example','Жишээ'):
    T('Local file ','Хадгалсан файл ')+esc(fileId.slice(0,8)))+'</span>':'';
  $('main').innerHTML='<div class="intro"><div><div class="schoolname">'+(privateView?icon('cap'):schoolsLink())+'<span>'+school()+'</span>'+origin+'</div><h1>'+T('Class '+esc(klass)+' timetable',esc(klass)+' ангийн хуваарь')+'</h1><div class="meta">'+icon('calendar')+esc(v.year)+' <i></i> '+esc(suffix())+' <i></i> '+T('Edition ','Хувилбар ')+esc(v.edition.slice(0,8))+'</div></div><div class="introactions">'+
  btn('newTimetable',privateView?T('New personal draft','Шинэ хувийн ноорог'):
    student && profile!==NBIS?T('Use this format','Энэ загварыг ашиглах'):T('Create timetable','Хуваарь үүсгэх'),'plus',true)+label(T('Class','Анги'),'<select id="classSelect">'+options(profile.classes,klass,x=>T('Class ','Анги ')+x)+'</select>')+
  '<button class="btn print" id="print">'+printIcon+T('Print','Хэвлэх')+'</button></div></div><section class="now" id="now" aria-label="'+T('Current school status','Одоогийн төлөв')+'"></section>'+
  '<section class="sheet"><div class="sheethead"><h2>'+T(weekly?'Weekly schedule':'Daily schedule',weekly?'Долоо хоногийн хуваарь':'Өдрийн хуваарь')+'</h2><div class="tools"><div class="switch"><button id="weekly" aria-pressed="'+weekly+'">'+iconText('calendar',T('Week','Долоо хоног'))+'</button><button id="daily" aria-pressed="'+!weekly+'">'+iconText('layout',T('Day','Өдөр'))+'</button></div>'+btn('today',T('Today','Өнөөдөр'))+'</div></div><div id="dayTabs"></div><div class="scroll" id="grid"></div></section><div class="legend" id="legend"></div>';
  $('classSelect').onchange=()=>{
    klass=control('classSelect').value;
    if(student)local.rememberClass(fileId,klass);
    else if(profile===NBIS){prefs.klass=klass;savePrefs()}
    schedule();
  };
  for(const id of ['weekly','daily'])bind(id,()=>{prefs.view=id;savePrefs();schedule()});
  bind('today',()=>{selectedDay=todayIndex(profile,true);prefs.view='daily';savePrefs();schedule()});
  bind('newTimetable',()=>privateView?access.newDraft():
    location.assign(student && profile!==NBIS?'?new&custom#'+fileId:'?new'));bind('print',()=>window.print());
  if(!weekly)dayTabs(profile,selectedDay,index=>{selectedDay=index;schedule()});
  const status=live(v,klass,new Date(),profile);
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
  s ??= live(v,klass,new Date(),profile);
  $('now').innerHTML=statusBar(s);
  if(s.day===highlightedDay && s.current?.id===highlightedPeriod)return;
  highlightedDay=s.day;
  highlightedPeriod=s.current?.id;
  const grid=$('grid');
  for(const heading of grid.querySelectorAll('[data-heading-day]')){
    const today=profile.weekdays[Number(heading.dataset.headingDay)]===s.day;
    heading.classList.toggle('currentday',today);
    heading.querySelector('.todaydot').hidden=!today;
  }
  for(const cell of grid.querySelectorAll('td[data-days]')){
    const active=cell.parentElement.dataset.period===highlightedPeriod &&
      cell.dataset.days.split(',').includes(String(profile.weekdays.indexOf(s.day)));
    cell.classList.toggle('activecell',active);
  }
}
function renderGrid(){
  highlightedDay=undefined;
  const daily=prefs.view==='daily';
  const days=daily?[selectedDay]:v.days.map((_,i)=>i), slots=days.map(d=>classDay(v,d,klass,profile));
  const ids=[...new Set(slots.flatMap(arr=>arr.map(p=>p.id)))].sort((a,b)=>slots.flat().find(p=>p.id===a).start.localeCompare(slots.flat().find(p=>p.id===b).start));
  const headings='<th scope="col">'+T('Time','Цаг')+'</th>'+days.map(i=>'<th scope="col" data-heading-day="'+i+'">'+dayLabel(profile.weekdays[i])+' <i class="todaydot" hidden></i></th>').join('');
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
  const slot=classDay(v,day,klass,profile).find(p=>p.id===id);
  const evidence=slot.lessons.map(c=>'<article class="detail"><span class="key">'+catDot(c.category)+esc(category(c.category))+'</span><h3>'+esc(lessonName(c))+'</h3><dl>'+
    [[T('Subject','Хичээл'),curriculumSubject(c.category,subject(c.subject))],[T('Classes','Ангиуд'),c.classes.join(' + ')],[T('Verification','Нягтлалт'),T('Verified','Нягталсан')]].map(([k,val])=>'<dt>'+esc(k)+'</dt><dd>'+esc(val)+'</dd>').join('')+'</dl></article>').join('');
  modal(dayLabel(profile.weekdays[day])+' · '+T('Period ','Цаг ')+id,'<p>'+esc(slot.start+'–'+slot.end)+' · '+esc(klass)+'</p>'+(slot.type==='lunch'&&slot.uncertain?'<p class="notice">'+T('Lunch takes priority. Review the conflicting source assignment.','Үдийн завсарлага давуу. Давхардсан бичлэгийг нягтална уу.')+'</p>':'')+evidence+(slot.uncertain?'<p class="notice">'+T('Some assignments still need verification.','Зарим хичээлийг нягтлах шаардлагатай.')+'</p>':''));
}
function settings(){
  const field=(key,title,values,labels)=>label(title,'<select id="pref-'+key+'">'+options(values,prefs[key],x=>labels[values.indexOf(x)])+'</select>');
  modal(T('Display settings','Харагдацын тохиргоо'),'<div class="formgrid">'+field('lang',T('Language','Хэл'),['en','mn'],['English','Монгол'])+
    field('theme',T('Appearance','Өнгөний горим'),['system','light','dark'],[T('System','Систем'),T('Light','Цайвар'),T('Dark','Бараан')])+
    field('view',T('Timetable view','Хуваарийн харагдац'),['weekly','daily'],[T('Weekly','Долоо хоног'),T('Daily','Өдөр')])+'</div><h3>'+T('Lesson details','Хичээлийн мэдээлэл')+'</h3>'+
    [['category',T('Curriculum categories','Хөтөлбөрийн ангилал')]].map(([key,name])=>'<label class="check"><input type="checkbox" id="pref-'+key+'" '+(prefs[key]?'checked':'')+'> '+name+'</label>').join('')+'<div class="actions">'+btn('apply',T('Save settings','Хадгалах'),'check',true)+'</div>');
  bind('apply',()=>{
    for(const key of ['lang','theme','view'])prefs[key]=control('pref-'+key).value;
    prefs.category=$('pref-category').checked;
    savePrefs();close();access?.redraw();
    if(directory || student&&!v){header();return showLocal()}
    if(!privateView){header();if(v)schedule();else refreshPublic()}
  });
}
$('close').onclick=close;
$('dialog').onclose=()=>{
  if(!$('dialog').open){$('modalTitle').textContent='';$('modalContent').replaceChildren()}
};
savePrefs();
header();
const access=local?null:schoolAccess(privateView && route.getAll('school').length!==1?'':route.get('school'),showSchool);
async function showLocal(){
  if(directory)return local.showSchools();
  try{
    const copy=await local.openStudent(fileId);
    profile=copy.profile;
    v=copy.schedule;
    klass=local.selectedClass(fileId,profile);
    selectedDay=todayIndex(profile);
    header();
    schedule();
  }catch(error){
    v=null;
    header();
    $('main').innerHTML='<section class="panel schoolMessage" role="alert"><p>'+esc(error.message)+'</p>'+schoolsLink()+'</section>';
  }
}
function refresh(){
  access.refresh();
  if(!privateView)refreshPublic();
}
if(local){
  await showLocal();
  window.addEventListener('pageshow',e=>{if(e.persisted)showLocal()});
  if(student)window.addEventListener('hashchange',()=>location.reload());
}else{
  window.addEventListener('online',refresh);
  refresh();
  setInterval(()=>{if(!document.hidden)refresh()},60000);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(!local)refresh();updateTime()}});
if(!directory)setInterval(updateTime,30000);
