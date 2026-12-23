import {NBIS} from './profile.js';
import {maxStudentBytes,readStudentFile,studentCopy} from './student-file.js';
import {readStudent,saveStudent,listStudents,forgetStudent} from './storage.js';
import {$,T,esc,btn,modal,close,bind,run,download,schoolTitle,dayLabel} from './ui.js';

const example='./examples/Example-Academy.json';
const localLink=id=>'?student#'+id;
const choice=id=>'classframe.student.class.'+id;
const unavailable=()=>T('That file is unavailable on this device. Open it again under Schools.',
  'Энэ төхөөрөмжид файл олдсонгүй. Сургуулиуд хэсэгт дахин нээнэ үү.');
const storageError=()=>T('Could not save school files. Check your browser storage and free space.',
  'Файл хадгалах боломжгүй. Хөтчийн хадгалах сан болон сул зайг шалгана уу.');
const term=s=>esc(s.year)+' · '+T('Term ','Улирал ')+esc(s.term);
const link=(href,text)=>'<a class="btn" href="'+esc(href)+'">'+esc(text)+'</a>';

async function sampleFile(){
  const response=await fetch(example);
  if(!response.ok)throw Error(unavailable());
  return response.json();
}

export async function openStudent(id){
  // Never use a URL fragment as a network address or a private school ID.
  try{
    if(id==='example')return studentCopy(await sampleFile());
    if(/^[a-f0-9]{64}$/.test(id))return studentCopy(await readStudent(id));
  }catch{/* A cleared or invalid entry cannot fall back to another school. */}
  throw Error(unavailable());
}

export function selectedClass(id,profile){
  try{
    const name=localStorage.getItem(choice(id));
    if(profile.classes.includes(name))return name;
  }catch{}
  return profile===NBIS?'9A':profile.classes[0];
}
export function rememberClass(id,name){
  try{localStorage.setItem(choice(id),name)}catch{}
}

function preview(copy,exists){
  const {id,profile,schedule}=copy;
  const periods=schedule.days.flatMap(d=>d.periods);
  const lessons=periods.reduce((sum,p)=>sum+p.lessons.length,0);
  const lunch={...profile.lunch,...schedule.lunch};
  const flags=periods.reduce((sum,p)=>sum+new Set([
    ...p.review,...p.lessons.flatMap(l=>l.classes.filter(c=>lunch[c]===p.id))
  ]).size,0);
  modal(T('Review school file','Сургуулийн файлыг шалгах'),
    '<div class="schoolPreview"><h3>'+esc(schoolTitle(profile))+'</h3><p>'+term(schedule)+' · '+esc(profile.timeZone)+'</p>'+
    '<p>'+profile.weekdays.map(dayLabel).join(', ')+'</p><p>'+T('Classes','Ангиуд')+' · '+esc(profile.classes.join(', '))+'</p>'+
    '<p>'+lessons+T(' lessons',' хичээл')+' · '+flags+T(' class periods to check',' нягтлах цаг')+'</p></div>'+
    '<p>'+T('Only open files from someone you trust. Anyone using this browser can see saved files. They do not update automatically.',
      'Итгэдэг эх сурвалжаас авсан файлаа нээнэ үү. Энэ хөтчийг ашиглах хүн бүр хадгалсан файлыг харж болно. Файл автоматаар шинэчлэгдэхгүй.')+
    '</p><div class="actions">'+btn('cancelFile',T('Cancel','Цуцлах'))+
    btn('saveFile',exists?T('Open saved copy','Хадгалсан хувийг нээх'):T('Save and open','Хадгалж нээх'),'book',true)+'</div>');
  bind('cancelFile',close);
  bind('saveFile',async e=>{
    const button=e.currentTarget;
    button.disabled=true;
    try{await saveStudent(copy)}
    catch{button.disabled=false;throw Error(storageError())}
    location.assign(localLink(id));
  });
}

export async function showSchools(){
  let saved=[],failure='';
  try{saved=await listStudents()}catch{failure=storageError()}
  const row=(title,detail,actions)=>'<article class="version"><div><h3>'+esc(title)+
    '</h3><small>'+detail+'</small></div><div class="tools">'+actions+'</div></article>';
  const open=T('Open','Нээх');
  $('main').innerHTML='<div class="intro"><div><h1>'+T('Schools','Сургуулиуд')+'</h1><p>'+
    T('Choose a timetable or open a school file on this device.','Хуваарь сонгох эсвэл энэ төхөөрөмж дээр сургуулийн файл нээнэ үү.')+
    '</p></div><div class="tools">'+link('?new&custom',T('Create for another school','Өөр сургуульд хуваарь үүсгэх'))+
    btn('openFile',T('Open school file','Сургуулийн файл нээх'),'upload',true)+
    '<input id="schoolFile" type="file" accept=".json,application/json" hidden></div></div>'+
    '<div class="schoolList"><section class="panel"><h2>'+T('Available timetables','Хуваариуд')+'</h2>'+
    row(schoolTitle(NBIS),T('Public · Checks for updates online','Нээлттэй · Интернэтээр шинэчлэгдэнэ'),link('?default',open))+
    row(T('Example Academy','Жишээ сургууль'),T('Fictional example · Blue and Gold classes · Saturday lessons',
      'Жишээ хуваарь · Blue, Gold анги · Бямба гарагт хичээлтэй'),
      btn('downloadSample',T('Download sample','Жишээ файл татах'),'download')+
      link(localLink('example'),T('Try example','Жишээг үзэх')))+'</section>'+
    '<section class="panel"><h2>'+T('Saved on this device','Энэ төхөөрөмжид хадгалсан')+'</h2><p role="status">'+
    (failure||T('These copies stay in this browser. Open a new file when a timetable changes.',
      'Эдгээр хувь энэ хөтөчид хадгалагдана. Хуваарь өөрчлөгдвөл шинэ файлыг нээнэ үү.'))+'</p>'+
    saved.map(info=>row(schoolTitle(info),term(info)+' · '+T('File ','Файл ')+esc(info.id.slice(0,8))+
      ' · '+T('Saved ','Хадгалсан ')+esc(new Date(info.saved).toLocaleString(T('en-GB','mn-MN'),{dateStyle:'medium',timeStyle:'short'})),
      btn('remove-'+info.id,T('Remove','Устгах'),'trash')+link(localLink(info.id),open))).join('')+
    (saved.length||failure?'':'<small>'+T('No school files saved yet.','Сургуулийн файл хадгалаагүй байна.')+'</small>')+
    '</section></div>';
  for(const info of saved)bind('remove-'+info.id,async()=>{
    if(!confirm(T('Remove this copy from this browser?','Энэ хувийг хөтчөөс устгах уу?')+'\n'+schoolTitle(info)+' · '+info.year+' · '+info.id.slice(0,8)))return;
    await forgetStudent(info.id);
    try{localStorage.removeItem(choice(info.id))}catch{}
    await showSchools();
  });
  bind('downloadSample',async()=>{
    // Direct download links can bypass the service worker while offline.
    const data=await sampleFile();
    studentCopy(data);
    download(JSON.stringify(data),'Example-Academy.json','application/json');
  });
  const input=$('schoolFile');
  bind('openFile',()=>input.click());
  let current=0;
  input.onchange=run(async()=>{
    const file=input.files[0];
    if(!file)return;
    const request=++current;
    input.value='';
    if(file.size>maxStudentBytes)throw Error(T('Choose a school file up to 1 MiB.','1 МиБ хүртэлх файл сонгоно уу.'));
    let copy;
    try{copy=await readStudentFile(file)}
    catch{
      if(request!==current || !input.isConnected)return;
      throw Error(T('Choose a file from Share school file. Open private backups in My timetables.',
      'Сургуулийн файл хуваалцах хэсгээс татсан файлыг сонгоно уу. Хувийн нөөцөө Миний хуваарь хэсэгт нээнэ үү.'))}
    if(request===current && input.isConnected)preview(copy,saved.some(s=>s.id===copy.id));
  });
}
