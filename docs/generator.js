import {curriculumSubject} from './public-schema.js';
import {icon} from './icons.js';
import {classDay,live,needsReview} from './model.js';
import {read} from './storage.js';
import {schoolTitle,zoneName,todayIndex,dayTabs,$,control,esc,prefs,savePrefs,T,dayLabel,subject,category as categoryLabel,tone,iconText,btn,options,label,modal,close,bind,run} from './ui.js';
import {showLibrary,leaveEditor} from './manage.js';
import {NBIS,profileFor} from './profile.js';

let v,selectedVersion, page='schedule',profile=NBIS,klass=prefs.klass,selectedDay=todayIndex(profile);
const school=()=>esc(schoolTitle(profile));
const category=value=>categoryLabel(value,profile);
const suffix=()=>T('Term '+v.term,v.term+'-р улирал');
const catDot=c=>'<i aria-hidden="true" class="dot '+tone(c)+'"></i>';
const settingIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><path d="M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg>';
const clockIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>';
const printIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><path d="M7 8V3h10v5M7 16H4V8h16v8h-3M7 13h10v8H7z"/><path d="M16 10h2"/></svg>';
const stateLabel=t=>({lunch:T('LUNCH BREAK','ҮДИЙН ЗАВСАРЛАГА'),free:T('Free Period','Сул цаг'),end:T('End of Class','Хичээл дууссан'),review:T('Needs verification','Нягтлах шаардлагатай'),break:T('Break','Завсарлага'),weekend:T('No school today','Өнөөдөр хичээлгүй'),before:T('Before school','Хичээл эхлээгүй')}[t]||'');
const subjectName=c=>curriculumSubject(c.category,subject(c.subjectOverride||c.teacher?.subject||T('Needs verification','Нягтлах шаардлагатай')));
const lessonName=c=>!c.subjectOverride&&['CT','ASC','Mentoring','Other'].includes(c.category)?category(c.category):subjectName(c);
function lessonNames(slot){return [...new Set(slot.lessons.map(lessonName))].join(' / ')}
function header(){
  $('bar').innerHTML='<div class="shell nav"><a id="brand" href="#schedule"><img src="./assets/brand.svg" alt="">Classframe</a><nav aria-label="'+T('Main navigation','Үндсэн цэс')+'">'+
    '<button id="scheduleNav" class="navlink '+(page==='schedule'?'on':'')+'">'+iconText('calendar',T('Timetable','Хуваарь'))+'</button><button id="libraryNav" class="navlink '+(page==='library'?'on':'')+'">'+iconText('book',T('Library','Хуваарийн сан'))+'</button></nav>'+
    '<button class="btn settings" id="settings" aria-label="'+T('Settings','Тохиргоо')+'">'+settingIcon+'<span>'+T('Settings','Тохиргоо')+'</span></button></div>';
  bind('scheduleNav',()=>navigate('schedule'));bind('libraryNav',()=>navigate('library'));bind('settings',settings);
  $('brand').onclick=run(async e=>{e.preventDefault();await navigate('schedule')});
  $('footer').innerHTML=page==='library'?'<span>'+T('Personal library · saved in this browser','Хувийн сан · энэ хөтөчид хадгалагдана')+'</span>':'<span>'+school()+'</span><span>'+esc(zoneName(profile))+'</span>';
}
async function navigate(where, create=false){
  if(!(await leaveEditor()))return;
  v=where==='library'?null:await read('versions',await read('meta','active')||'');
  page=v?'schedule':'library';
  if(!v){
    header();
    await showLibrary(()=>navigate('schedule'),()=>navigate('library'),create);
    return;
  }
  profile=profileFor(v);
  if(v.id!==selectedVersion || !profile.classes.includes(klass) || selectedDay>=profile.weekdays.length){
    klass=profile===NBIS?prefs.klass:profile.classes[0];
    selectedDay=todayIndex(profile);
  }
  selectedVersion=v.id;
  header();
  history.replaceState(null,'','?mine');
  schedule();
}
function duration(minutes){
  if(minutes===null)return '';
  const h=Math.floor(minutes/60),m=minutes%60;
  return h?(h+T('h','ц')+(m?' '+m+T('m','м'):'')):m+T(' min',' мин');
}
function statusBar(s){
  const now=s.type==='lesson'?lessonNames(s.current):stateLabel(s.type);
  const detail=s.type==='lesson'?s.current.lessons.map(c=>[c.teacher.name,c.room&&T('Room ','Өрөө ')+c.room].filter(Boolean).join(' · ')).join(' / '):'';
  const date=new Intl.DateTimeFormat(prefs.lang==='mn'?'mn-MN':'en-GB',{timeZone:profile.timeZone,day:'numeric',month:'short'}).format(new Date());
  return '<div class="nowpart"><span class="eyeline">'+clockIcon+T('School time','Сургуулийн цаг')+'</span><strong class="clock">'+esc(s.time)+'</strong><small>'+dayLabel(s.day)+' · '+esc(date)+'</small></div>'+
  '<div class="nowpart"><span class="eyeline"><i class="statuslight"></i>'+T('Right now','Одоо')+'</span><strong>'+esc(now)+'</strong><small>'+esc([detail,s.remaining!==null?duration(s.remaining)+T(' remaining',' үлдсэн'):profile!==NBIS?profile.timeZone:s.type==='weekend'?T('Weekend','Амралтын өдөр'):T('Ulaanbaatar time','Улаанбаатарын цагаар')].filter(Boolean).join(' · '))+'</small></div>'+
  '<div class="nowpart"><span class="eyeline">'+icon('right')+T('Next lesson','Дараагийн хичээл')+'</span><strong>'+esc(s.next?lessonNames(s.next):'—')+'</strong><small>'+esc(s.next?[dayLabel(s.nextDay),s.next.start,T('in ','')+duration(s.untilNext)+T('',' дараа')].join(' · '):T('No confirmed lesson','Баталгаажсан хичээл алга'))+'</small></div>';
}
function schedule(){
  $('main').onclick=null;
  const weekly=prefs.view==='weekly';
  $('main').innerHTML='<div class="intro"><div><div class="schoolname">'+icon('cap')+school()+' <span class="pill">'+T('Personal','Хувийн')+'</span></div><h1>'+T('Class '+esc(klass)+' timetable',esc(klass)+' ангийн хуваарь')+'</h1><div class="meta">'+icon('calendar')+esc(v.year)+' <i></i> '+esc(suffix())+' <i></i> '+esc(v.name)+'</div></div><div class="introactions">'+
  label(T('Class','Анги'),'<select id="classSelect">'+options(profile.classes,klass,x=>T('Class ','Анги ')+x)+'</select>')+
  '<button class="btn print" id="print">'+printIcon+T('Print','Хэвлэх')+'</button></div></div><section class="now" id="now" aria-label="'+T('Current school status','Одоогийн төлөв')+'"></section>'+
  '<section class="sheet"><div class="sheethead"><h2>'+T(weekly?'Weekly schedule':'Daily schedule',weekly?'Долоо хоногийн хуваарь':'Өдрийн хуваарь')+'</h2><div class="tools"><div class="switch"><button id="weekly" aria-pressed="'+weekly+'">'+iconText('calendar',T('Week','Долоо хоног'))+'</button><button id="daily" aria-pressed="'+!weekly+'">'+iconText('layout',T('Day','Өдөр'))+'</button></div>'+btn('today',T('Today','Өнөөдөр'))+'</div></div><div id="dayTabs"></div><div class="scroll" id="grid"></div></section><div class="legend" id="legend"></div>';
  $('classSelect').onchange=()=>{
    klass=control('classSelect').value;
    if(profile===NBIS){prefs.klass=klass;savePrefs()}
    schedule();
  };
  for(const id of ['weekly','daily'])bind(id,()=>{prefs.view=id;savePrefs();schedule()});
  bind('today',()=>{selectedDay=todayIndex(profile,true);prefs.view='daily';savePrefs();schedule()});
  bind('print',()=>window.print());
  if(!weekly)dayTabs(profile,selectedDay,index=>{selectedDay=index;schedule()});
  updateTime();
}
function slotCell(slot,day,active,variant){
  if(!slot)return '<td class="off">—</td>';
  let content='';
  if(slot.type==='lesson'){
    const groups=new Map();
    for(const lesson of slot.lessons){
      const key=JSON.stringify([lessonName(lesson),lesson.category,needsReview(v,lesson)]);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(lesson);
    }
    const visible=prefs.teacher||prefs.room?slot.lessons.map(c=>[c]):[...groups.values()];
    content=visible.map(group=>{const c=group[0];return '<span class="entry">'+(prefs.category?catDot(c.category):'')+'<span><b>'+esc(lessonName(c))+'</b>'+(group.length>1?'<small>'+group.length+T(' groups',' бүлэг')+'</small>':'')+
      (prefs.teacher?'<small>'+esc(c.teacher.name)+'</small>':'')+(prefs.room&&c.room?'<small>'+T('Room ','Өрөө ')+esc(c.room)+'</small>':'')+
      (prefs.category?'<small>'+esc(category(c.category))+'</small>':'')+(needsReview(v,c)?'<small class="flag">'+T('Needs verification','Нягтлах шаардлагатай')+'</small>':'')+'</span></span>'}).join('');
  }else content='<span class="state">'+esc(stateLabel(slot.type))+'</span>';
  if(slot.uncertain&&slot.type==='lesson')content+='<small class="flag">'+stateLabel('review')+'</small>';
  if(slot.type==='lunch'&&slot.lessons.length)content+='<small class="flag">'+T('Conflicting entry','Давхардсан бичлэг')+'</small>';
  if(variant)content+='<small class="variant">'+esc(slot.start+'–'+slot.end)+'</small>';
  const interactive=slot.lessons.length||slot.type==='review';
  return '<td class="type-'+slot.type+(active?' activecell':'')+'">'+(interactive?'<button class="lessonbtn" data-cell="'+day+'" data-period="'+esc(slot.id)+'">'+content+'</button>':content)+'</td>';
}
function updateTime(){
  if(page!=='schedule'||!v||!$('now'))return;
  const s=live(v,klass), daily=prefs.view==='daily';
  $('now').innerHTML=statusBar(s);
  const days=daily?[selectedDay]:v.days.map((_,i)=>i), slots=days.map(d=>classDay(v,d,klass));
  const ids=[...new Set(slots.flatMap(arr=>arr.map(p=>p.id)))].sort((a,b)=>slots.flat().find(p=>p.id===a).start.localeCompare(slots.flat().find(p=>p.id===b).start));
  const headings='<th scope="col">'+T('Time','Цаг')+'</th>'+days.map(i=>'<th scope="col" class="'+(profile.weekdays[i]===s.day?'currentday':'')+'">'+dayLabel(profile.weekdays[i])+(profile.weekdays[i]===s.day?' <i class="todaydot"></i>':'')+'</th>').join('');
  const rows=ids.map(id=>{
    const byDay=slots.map(arr=>arr.find(p=>p.id===id));
    const times=byDay.filter(Boolean).map(p=>p.start+'–'+p.end);
    const typical=times.slice().sort((a,b)=>times.filter(t=>t===b).length-times.filter(t=>t===a).length)[0];
    const lunch=byDay.every(p=>p?.type==='lunch'&&!p.lessons.length)&&new Set(times).size===1;
    return '<tr class="'+(lunch?'lunchrow':'')+'"><th scope="row"><small>'+T('Period ','Цаг ')+esc(daily?(v.days[selectedDay].periods.find(p=>p.id===id)?.printedId||id):id)+'</small>'+esc(typical)+'</th>'+
    (lunch?'<td class="type-lunch'+(days.includes(profile.weekdays.indexOf(s.day))&&s.current?.id===id?' activecell':'')+'" colspan="'+days.length+'">'+stateLabel('lunch')+'</td>':byDay.map((p,i)=>slotCell(p,days[i],profile.weekdays[days[i]]===s.day&&p?.id===s.current?.id,p&&typical!==p.start+'–'+p.end)).join(''))+'</tr>';
  });
  $('grid').innerHTML='<table class="schedule '+(daily?'day':'week')+'"><thead><tr>'+headings+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
  $('grid').onclick=e=>{const b=e.target instanceof Element && e.target.closest('[data-cell]');if(b instanceof HTMLButtonElement)details(+b.dataset.cell,b.dataset.period)};
  const cats=[...new Set(slots.flat().flatMap(p=>p.lessons.map(c=>c.category)))];
  $('legend').hidden=!prefs.category;
  $('legend').innerHTML=cats.map(c=>'<span>'+catDot(c)+esc(category(c))+'</span>').join('');
}
function details(day,id){
  const slot=classDay(v,day,klass).find(p=>p.id===id);
  const evidence=slot.lessons.map(c=>'<article class="detail"><span class="key">'+catDot(c.category)+esc(category(c.category))+'</span><h3>'+esc(lessonName(c))+'</h3><dl>'+
    [[T('Teacher','Багш'),c.teacher.name],[T('Subject','Хичээл'),subjectName(c)],[T('Room','Өрөө'),c.roomStatus==='review'?T('Needs verification','Нягтлах шаардлагатай'):c.room||T('Unknown','Тодорхойгүй')],[T('Classes','Ангиуд'),c.classes.join(' + ')],[T('Source row','Эхийн мөр'),c.row+' · '+c.original],[T('Verification','Нягтлалт'),needsReview(v,c)?stateLabel('review'):T('Verified','Нягталсан')]].map(([k,val])=>'<dt>'+esc(k)+'</dt><dd>'+esc(val)+'</dd>').join('')+'</dl></article>').join('');
  modal(dayLabel(profile.weekdays[day])+' · '+T('Period ','Цаг ')+id,'<p>'+esc(slot.start+'–'+slot.end)+' · '+esc(klass)+'</p>'+(slot.type==='lunch'?'<p class="notice">'+T('Lunch takes priority. Review the conflicting source assignment.','Үдийн завсарлага давуу. Давхардсан бичлэгийг нягтална уу.')+'</p>':'')+evidence+(slot.uncertain?'<p class="notice">'+T('This period contains unresolved source cells. Review the original photo in the Library.','Энэ цагт нягтлаагүй нүд байна. Хуваарийн сангаас эх зургийг харна уу.')+'</p>':''));
}
function settings(){
  const field=(key,title,values,labels)=>label(title,'<select id="pref-'+key+'">'+options(values,prefs[key],x=>labels[values.indexOf(x)])+'</select>');
  modal(T('Display settings','Харагдацын тохиргоо'),'<div class="formgrid">'+field('lang',T('Language','Хэл'),['en','mn'],['English','Монгол'])+
    field('theme',T('Appearance','Өнгөний горим'),['system','light','dark'],[T('System','Систем'),T('Light','Цайвар'),T('Dark','Бараан')])+
    field('view',T('Timetable view','Хуваарийн харагдац'),['weekly','daily'],[T('Weekly','Долоо хоног'),T('Daily','Өдөр')])+'</div><h3>'+T('Lesson details','Хичээлийн мэдээлэл')+'</h3>'+
    [['teacher',T('Teacher names','Багшийн нэр')],['room',T('Classrooms','Өрөө')],['category',T('Curriculum categories','Хөтөлбөрийн ангилал')]].map(([key,name])=>'<label class="check"><input type="checkbox" id="pref-'+key+'" '+(prefs[key]?'checked':'')+'> '+name+'</label>').join('')+'<div class="actions">'+btn('apply',T('Save settings','Хадгалах'),'check',true)+'</div>');
  bind('apply',async()=>{for(const key of ['lang','theme','view'])prefs[key]=control('pref-'+key).value;for(const key of ['teacher','room','category'])prefs[key]=/** @type {HTMLInputElement} */($('pref-'+key)).checked;savePrefs();close();header();if(page==='schedule')schedule();else await navigate('library')});
}
$('close').onclick=close;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateTime()});
savePrefs();
const requested=new URLSearchParams(location.search);
const create=requested.has('new');
if(create)history.replaceState(null,'','?library');
navigate(create||requested.has('library')?'library':'schedule',create).catch(error=>{
  $('main').textContent=T('Local storage is unavailable. Allow site storage or open the school timetable.','Хадгалах санг зөвшөөрөх эсвэл сургуулийн хуваарийг нээнэ үү.');
  const link=document.createElement('a');link.href='?default';link.textContent=T('School timetable','Сургуулийн хуваарь');$('main').append(' ',link);
  console.error(error);
});
setInterval(updateTime,30000);
