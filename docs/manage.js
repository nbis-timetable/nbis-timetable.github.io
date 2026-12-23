import {applyTermCorrections} from './term-corrections.js';
import {curriculumSubject} from './public-schema.js';
import {publicRelease} from './public-export.js';
import {schoolFile} from './student-file.js';
import {profileFor} from './profile.js';
import {profileFields,readProfile} from './profile-form.js';
import {CATEGORIES,newVersion,uid,clone,parseRaw,makeCell,confirmTeachers,setDayScan,validateVersion,needsReview} from './model.js';
import {read,libraryItems,putDraft,dropDraft,commit,switchVersion,removeVersion,exportVersion,fileData,photoURL} from './storage.js';
import {$,control,actionButtons,esc,T,schoolTitle,dayLabel,subject,category,btn,options,label,modal,close,toast,bind,run,download} from './ui.js';
import {icon} from './icons.js';

let draft=null, day=0, view='teachers', filter='review', pending=Promise.resolve(), controller=null;
let schedulePage,libraryPage;
const current=()=>draft.version;
const schoolDay=i=>dayLabel(profileFor(current()).weekdays[i]);
const schoolName=v=>esc(schoolTitle(profileFor(v)));
const notice=s=>'<p class="notice">'+esc(s)+'</p>';
const incoming=()=>T('Needs verification','Нягтлах шаардлагатай');
function score(record){
  return Number.isFinite(record.confidence) && record.raw ?
    '<small>'+T('OCR score ','Танилтын оноо ')+Math.round(record.confidence)+'/100</small>':'';
}
function priority(cell){
  const scan=cell.scan;
  return cell.status==='review' && scan && (scan.weak || scan.unclearGrid || scan.merged ||
    scan.method || !scan.raw || scan.confidence<60 || (!cell.classes.length && cell.category==='Standard'));
}
function evidence(cell){
  const scan=cell.scan;
  if(!scan)return '';
  if(scan.unclearGrid)return '<small>'+T('Check grid alignment','Мөр, баганын байрлалыг шалгана уу')+'</small>';
  if(scan.merged)return '<small>'+T('Merged cells','Нэгтгэсэн нүднүүд')+'</small>';
  if(!scan.raw && cell.status==='review')return '<small>'+T('Check for faint text','Бүдэг бичвэр байгаа эсэхийг шалгана уу')+'</small>';
  if(scan.weak)return '<small>'+T('Check faint marks','Бүдэг тэмдэглэгээг шалгана уу')+'</small>'+score(scan);
  if(scan.method)return '<small>'+T('Second reading','Дахин таньсан')+'</small>'+score(scan);
  return score(scan);
}
const status=c=>c==='verified'?T('Verified','Нягталсан'):incoming();
const item=(id,value,type='text',extra='')=>'<input id="'+id+'" type="'+type+'" value="'+esc(value)+'" '+extra+'>';
const imageInput=(id,multiple=false)=>'<input id="'+id+'" type="file" accept="image/jpeg,image/png,image/webp" '+(multiple?'multiple':'')+'>';
const action=(key,id,text)=>'<button class="btn" data-action="'+key+'" data-id="'+esc(id)+'">'+text+'</button>';
async function persist(){
  const owner=draft,snapshot=clone(owner);
  const next=pending.then(async()=>{snapshot.sequence=owner.sequence;owner.sequence=await putDraft(snapshot)});
  pending=next.catch(e=>{toast(e.message)});
  await next;
}
export async function leaveEditor() {
  if(controller){toast(T('Finish or cancel the current scan first.','Уншилтыг дуусгах эсвэл цуцална уу.'));return false}
  if(draft){await persist();draft=null}
  return true;
}
export async function showLibrary(onSchedule,onLibrary,create=false) {
  schedulePage=onSchedule;libraryPage=onLibrary;
  history.replaceState(null,'','?library');
  async function createDraft(){
    draft={key:uid(),base:null,sequence:0,version:newVersion()};
    await persist();
    enter();
  }
  if(create){await createDraft();return}
  const [versions,drafts,active]=await Promise.all([libraryItems('versions'),libraryItems('drafts'),read('meta','active')]);
  $('main').innerHTML='<div class="intro"><div><div class="schoolname">'+icon('book')+T('Timetable management','Хуваарь удирдах')+'</div><h1>'+T('Timetable library','Хуваарийн сан')+'</h1><p>'+T('Versions and photos are saved in this browser on this device.','Хувилбар, зургууд энэ төхөөрөмжийн хөтөчид хадгалагдана.')+'</p></div><div class="tools">'+btn('schoolDefault',T('View school timetable','Сургуулийн хуваарь харах'),'calendar')+btn('localSchools',T('Schools','Сургуулиуд'),'cap')+btn('import',T('Import backup','Нөөцөөс сэргээх'),'upload')+btn('customDraft',T('Other school format','Өөр сургуулийн загвар'))+btn('create',T('Create New Timetable','Шинэ хуваарь үүсгэх'),'plus',true)+'</div></div><input id="backupFile" type="file" accept=".json,application/json" hidden>'+
    '<section class="panel"><h2>'+T('Saved timetables','Хадгалсан хуваарь')+'</h2>'+versions.sort((a,b)=>b.modified.localeCompare(a.modified)).map(v=>'<article class="version"><div><div class="versiontitle"><h3>'+esc(v.name)+'</h3>'+(v.id===active?'<span class="pill">'+T('Active','Идэвхтэй')+'</span>':'')+'</div><small>'+schoolName(v)+' · '+esc(v.year)+' · '+T('Term ','Улирал ')+esc(v.term)+' · '+v.teacherCount+' '+T('teachers','багш')+'</small></div><div class="tools">'+action('open',v.id,T('Open','Нээх'))+action('edit',v.id,T('Edit','Засах'))+action('export',v.id,T('Private backup','Хувийн нөөц'))+action('release',v.id,T('Export student timetable','Сурагчийн хуваарь татах'))+action('share',v.id,T('Share school file','Сургуулийн файл хуваалцах'))+action('more',v.id,T('More','Бусад'))+'</div></article>').join('')+(versions.length?'':'<p>'+T('No saved timetables.','Хадгалсан хуваарь алга.')+'</p>')+'</section>'+
    (drafts.length?'<section class="panel"><h2>'+T('Drafts','Ноорог')+'</h2>'+drafts.map(d=>'<article class="version"><div><h3>'+esc(d.version.name||T('Untitled draft','Нэргүй ноорог'))+'</h3><small>'+schoolName(d.version)+' · '+d.version.scanned+'/'+d.version.days+' '+T('weekdays scanned','өдрийг уншсан')+'</small></div><div class="tools">'+action('resume',d.key,T('Continue','Үргэлжлүүлэх'))+action('discard',d.key,T('Discard','Устгах'))+'</div></article>').join('')+'</section>':'');
  bind('create',createDraft);
  bind('localSchools',()=>location.assign('?schools'));
  bind('customDraft',()=>location.assign('?new&custom'));
  bind('schoolDefault',()=>location.assign('?default'));
  bind('import',()=>$('backupFile').click());$('backupFile').onchange=run(async e=>{
    const file=e.target.files[0];if(!file)return;
    if(file.size>160*1024*1024)throw Error('Choose a backup smaller than 160 MiB.');
    const data=JSON.parse(await file.text());if(data.format!=='classframe-backup')throw Error(T('Choose a Classframe version backup.','Classframe хуваарийн нөөц файл сонгоно уу.'));
    const v=validateVersion(data.version);applyTermCorrections(v);const existing=await read('versions',v.id);
    if(existing&&!confirm(T('Restore this backup over the saved version with the same ID?','Ижил дугаартай хувилбарыг нөөцөөс сэргээх үү?')))return;
    await commit(v,{base:existing?.revision??null,activate:!active});await libraryPage();toast(T('Backup restored.','Нөөц сэргээгдлээ.'));
  });
  $('main').onclick=run(async e=>{
    const b=e.target.closest('[data-action]');if(!b)return;
    const id=b.dataset.id,act=b.dataset.action;
    if(act==='discard'){if(confirm(T('Delete this draft?','Нооргийг устгах уу?'))){await dropDraft(id);await libraryPage()}return}
    if(act==='resume'){draft=await read('drafts',id);if(!draft)throw Error('Draft unavailable.');enter();return}
    if(act==='open'){await switchVersion(id);await schedulePage();return}
    const existing=act==='edit' && drafts.find(d=>d.version.id===id);
    if(existing){
      draft=await read('drafts',existing.key);
      if(!draft)throw Error('Draft unavailable.');
      enter();return;
    }
    const v=await read('versions',id);if(!v)throw Error('Version no longer exists.');
    if(act==='edit'){draft={key:uid(),base:v.revision,sequence:0,version:v};await persist();enter();return}
    if(act==='export'){download(await exportVersion(v),'timetable-'+v.id+'.json','application/json');toast(T('Backup exported.','Нөөц татагдлаа.'))}
    if(act==='share'){
      const text=await schoolFile(v);
      modal(T('Share school file','Сургуулийн файл хуваалцах'),
        '<p><b>'+schoolName(v)+'</b> · '+esc(v.year)+' · '+T('Term ','Улирал ')+esc(v.term)+'</p><p>'+
        T('Anyone with this file can open it under Schools. It includes school and class labels, times and student lessons. Check that these can be shared. Teacher records, room numbers and photos are excluded.',
          'Энэ файлыг авсан хүн бүр Сургуулиуд хэсэгт нээж болно. Сургууль, ангийн нэр, цаг, хичээл багтана. Хуваалцах эрхтэй эсэхээ шалгана уу. Багшийн бүртгэл, өрөө, зураг орохгүй.')+
        '</p><div class="actions">'+btn('downloadSchool',T('Download school file','Сургуулийн файл татах'),'download',true)+'</div>');
      bind('downloadSchool',()=>{
        download(text,'Classframe-'+v.year.trim()+'-'+v.term.trim()+'.json','application/json');
        close();
      });
    }
    if(act==='release'){
      const release=await publicRelease(v);
      download(JSON.stringify(release),'timetable.json','application/json');
      toast(T('Student timetable downloaded.','Сурагчийн хуваарийг татлаа.'));
    }
    if(act==='more'){
      modal(v.name,'<p>'+T('Created','Үүсгэсэн')+' · '+esc(v.created)+'<br>'+T('Last modified','Зассан')+' · '+esc(v.modified)+'</p>'+label(T('Version name','Хувилбарын нэр'),item('rename',v.name))+'<div class="actions">'+btn('deleteVersion',T('Delete version','Хувилбар устгах'),'trash')+btn('renameSave',T('Rename','Нэр солих'),'check',true)+'</div>');
      bind('renameSave',async()=>{const name=control('rename').value.trim();if(!name)throw Error('Enter a version name.');v.name=name;await commit(v,{base:v.revision,activate:false});close();await libraryPage()});
      bind('deleteVersion',async()=>{if(!confirm(T('Delete this saved version and its drafts?','Хадгалсан хувилбар болон нооргуудыг устгах уу?')))return;await removeVersion(id);close();await libraryPage()});
    }
  });
}
function enter(){day=0;filter='review';view=current().confirmed?'weekdays':'teachers';$('main').onclick=null;editor()}
function draftFormat(){
  const v=current(),profile=profileFor(v);
  const locked=v.days.some(d=>d.scanned);
  modal(T('Personal timetable format','Хувийн хуваарийн загвар'),
    '<p>'+(locked?T('This format has scanned days. Start a new draft to change its classes or calendar.',
      'Өдрийн зургуудыг уншуулсан байна. Анги, өдрүүдийг өөрчлөх бол шинэ ноорог үүсгэнэ үү.'):
      T('Changes apply only to this local draft. Changing the format creates a custom student export.',
        'Өөрчлөлт зөвхөн энэ ноорогт хамаарна. Загварыг өөрчилбөл сурагчийн хуваарийг тусгай загвараар татна.'))+
    '</p><form id="draftFormatForm"><fieldset class="format" '+(locked?'disabled':'')+'>'+
    profileFields(profile)+'</fieldset>'+(locked?'':'<div class="actions"><button class="btn primary" type="submit">'+
      T('Save format','Загвар хадгалах')+'</button></div>')+'</form>',true);
  $('draftFormatForm').onsubmit=run(async event=>{
    event.preventDefault();
    if(locked)return;
    const format=readProfile();
    if(JSON.stringify(profile)===JSON.stringify(format)){close();return}
    const {schema,days,lunch}=newVersion(format);
    draft.version={...v,schema,profile:format,days,lunch};
    try{await persist()}catch(error){draft.version=v;throw error}
    close();day=0;editor();
  });
}
function editor(){
  const v=current();
  $('main').innerHTML='<div class="editorhead"><div><div class="schoolname">'+icon('edit')+T('Timetable draft','Хуваарийн ноорог')+' · '+schoolName(v)+'</div><h1>'+esc(v.name||T('New timetable','Шинэ хуваарь'))+'</h1></div><div class="tools">'+btn('draftFormat',T('Timetable format','Хуваарийн загвар'),'cap')+btn('leave',T('Back to library','Сан руу буцах'),'left')+btn('cancelDraft',T('Discard draft','Ноорог устгах'))+'</div></div>'+
    '<div class="panel fields"><div class="formgrid">'+label(T('Version name','Хувилбарын нэр'),item('name',v.name))+label(T('Academic year','Хичээлийн жил'),item('year',v.year))+label(T('Term','Улирал'),item('term',v.term))+'</div></div>'+
    '<div class="steps">'+[['teachers',T('1. Teacher database','1. Багшийн бүртгэл')],['weekdays',T('2. Weekday photos','2. Өдрийн зураг')],['review',T('3. Review and save','3. Нягтлах, хадгалах')]].map(([id,text])=>'<button data-tab="'+id+'" aria-pressed="'+(view===id)+'" '+(id!=='teachers'&&!v.confirmed?'disabled':'')+'>'+text+'</button>').join('')+'</div><section id="editStage" class="panel"></section>';
  for(const id of ['name','year','term']){
    $(id).oninput=()=>{v[id]=control(id).value.trim()};
    $(id).onchange=run(persist);
  }
  bind('draftFormat',draftFormat);
  bind('leave',()=>libraryPage());bind('cancelDraft',async()=>{if(!confirm(T('Discard all changes in this draft?','Энэ нооргийн бүх өөрчлөлтийг устгах уу?')))return;await pending;await dropDraft(draft.key);draft=null;await libraryPage()});
  actionButtons('[data-tab]').forEach(b=>b.onclick=()=>{view=b.dataset.tab;editor()});
  if(view==='teachers')teacherStage();else if(view==='weekdays')weekdayStage();else reviewStage();
}
function invalidate(v){v.confirmed=false;v.days.forEach(d=>d.reviewed=false)}
function photoButton(key,title){return btn(key,title,'image')}
function showPhoto(src,title){
  const url=photoURL(src);if(!url)throw Error('Source photo unavailable.');
  modal(title,'<div class="photozoom"><img src="'+esc(url)+'" alt="'+esc(title)+'"></div><div class="actions">'+btn('zoom',T('Toggle full size','Зургийн хэмжээ солих'),'expand')+'</div>',true);
  bind('zoom',()=>document.querySelector('.photozoom').classList.toggle('full'));
}
function teacherStage(){
  const v=current();
  const extras=v.teachers.some(t=>t.homeroom||t.room||t.hours)?[['th','homeroom',T('Homeroom','Даасан анги')],['tm','room',T('Room','Өрөө')],['tw','hours',T('Teaching hours','Хичээлийн цаг')]]:[];
  $('editStage').innerHTML='<h2>'+T('Teacher database','Багшийн бүртгэл')+'</h2><p>'+T('Upload the numbered teacher list. Review each printed row before scanning a weekday.','Багшийн дугаартай жагсаалтыг оруулна уу. Өдрийн зургийг уншуулахын өмнө мөр бүрийг нягтална уу.')+'</p>'+
    '<div class="tools">'+label(T('Teacher information photo','Багшийн мэдээллийн зураг'),imageInput('teacherFile'))+(v.teacherSource?photoButton('teacherPhoto',T('View photo','Зураг харах'))+btn('rescanTeachers',T('Scan teacher rows','Багшийн мөр унших'),'scan'):'')+'</div>'+
    (v.teachers.length?'<div class="scroll formtable"><table><thead><tr>'+[T('Row','Мөр'),T('Teacher','Багш'),T('Subject','Хичээл'),...extras.map(e=>e[2]),T('Original text','Эх бичвэр'),''].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+v.teachers.map((t,i)=>'<tr><td>'+item('tr-'+i,t.row,'number','min="1" aria-label="Row"')+'</td><td>'+item('tn-'+i,t.name,'text','aria-label="Teacher"')+'</td><td>'+item('ts-'+i,t.subject,'text','aria-label="Subject"')+'</td>'+extras.map(([prefix,key,title])=>'<td>'+item(prefix+'-'+i,t[key],'text','aria-label="'+esc(title)+'"')+'</td>').join('')+'<td class="raw">'+esc(t.raw)+score(t)+'</td><td><button data-remove="'+i+'" aria-label="Remove row">×</button></td></tr>').join('')+'</tbody></table></div>':'')+
    '<div class="actions">'+(v.teacherSource?btn('addTeacher',T('Add teacher row','Багшийн мөр нэмэх'),'plus'):'')+(v.teachers.length?btn('confirmTeachers',T('Confirm teacher database','Багшийн бүртгэлийг батлах'),'check',true):'')+'</div>';
  $('teacherFile').onchange=run(async e=>{
    const file=e.target.files[0];if(!file)return;
    if(v.days.some(d=>d.scanned)){throw Error(T('Create a new timetable to replace the teacher photo after weekday scanning. Edit existing teacher rows here.','Өдрүүдийг уншсаны дараа багшийн зургийг солих бол шинэ хуваарь үүсгэнэ үү. Энд багшийн мөрийг засаж болно.'))}
    if(v.teachers.length&&!confirm(T('Replace the teacher photo and its current rows?','Багшийн зураг болон мөрүүдийг солих уу?')))return;
    await scan(file,'teachers',0);
  });
  bind('teacherPhoto',()=>showPhoto(v.teacherSource,T('Teacher information','Багшийн мэдээлэл')));
  bind('rescanTeachers',async()=>{if(v.days.some(d=>d.scanned))throw Error('Edit the confirmed rows here or start a new timetable for another roster.');if(v.teachers.length&&!confirm('Replace these teacher rows after successful recognition?'))return;await scan(await asFile(v.teacherSource),'teachers',0)});
  bind('addTeacher',async()=>{v.teachers.push({versionId:v.id,row:1+Math.max(0,...v.teachers.map(t=>Number(t.row)||0)),name:'',subject:'',raw:'',status:'review'});invalidate(v);await persist();editor()});
  for(const [i,t] of v.teachers.entries()){
    for(const [prefix,key] of [['tr','row'],['tn','name'],['ts','subject'],...extras]){
      $(prefix+'-'+i).onchange=run(async e=>{
        if(key==='row' && t.previousRow===undefined)t.previousRow=t.row;
        t[key]=key==='row'?Number(e.target.value):e.target.value.trim();t.status='review';invalidate(v);for(const tab of actionButtons('[data-tab]'))tab.disabled=tab.dataset.tab!=='teachers';await persist();
      });
    }
  }
  actionButtons('[data-remove]').forEach(b=>b.onclick=run(async()=>{
    const i=Number(b.dataset.remove);if(v.days.some(d=>d.scanned))throw Error('A scanned weekday references this roster. Edit the row instead.');
    v.teachers.splice(i,1);invalidate(v);await persist();editor();
  }));
  bind('confirmTeachers',async()=>{
    const next=clone(v);
    const renumber=new Map(next.teachers.filter(t=>t.previousRow!==undefined).map(t=>[t.previousRow,t.row]));
    for(const d of next.days)for(const c of d.cells)if(renumber.has(c.row))c.row=renumber.get(c.row);
    for(const t of next.teachers)delete t.previousRow;
    confirmTeachers(next);
    for(const d of next.days){if(!d.scanned)continue;for(const t of next.teachers)for(const p of d.periods)if(!d.cells.some(c=>c.row===t.row&&c.period===p.id))d.cells.push(makeCell(next,t.row,p.id,'','Standard','review'))}
    draft.version=next;await persist();view='weekdays';editor();
  });
}
async function asFile(src){const r=await fetch(photoURL(src));if(!r.ok)throw Error('Could not load the source photo.');const b=await r.blob();return new File([b],'timetable.'+(b.type.split('/')[1]||'jpg'),{type:b.type})}
async function scan(file,kind,index,reader) {
  const v=current();
  if(controller)throw Error('Another scan is running.');
  if(kind==='day' && !v.confirmed)throw Error('Confirm teacher rows before scanning a weekday.');
  controller=new AbortController();
  let ready=false,source;
  modal(kind==='teachers'?T('Scan teacher rows','Багшийн мөр унших'):schoolDay(index),'<p id="progressText" role="status"></p><div id="scanMount"></div><div class="actions">'+btn('stop',T('Cancel scan','Уншилт цуцлах'))+'</div>',true);
  const abort=()=>controller?.abort();$('close').onclick=abort;$('dialog').oncancel=e=>{e.preventDefault();abort()};bind('stop',abort);
  try{
    const scanPhoto=reader??(await import('./scanner.js')).scanPhoto;
    const result=await scanPhoto(file,{kind,day:profileFor(v).weekdays[index],teachers:clone(v.teachers),periods:clone(v.days[index].periods),
      profile:v.schema===3?v.profile:undefined,
      mount:$('scanMount'),signal:controller.signal,onProgress:s=>{if($('progressText'))$('progressText').textContent=s},
      async onDecoded(){
        // Keep the first valid roster available for manual entry on cancellation.
        // Replacements stay transactional until recognition succeeds.
        if(kind==='teachers'&&!v.teacherSource){
          source=await fileData(file);
          v.teacherSource=source;
          try{await persist()}catch(error){v.teacherSource=null;throw error}
        }
        ready=true;
      }
    });
    if(controller.signal.aborted)throw new DOMException('Cancelled','AbortError');
    const next=clone(v);
    if(kind==='teachers'){
      if(!result.teachers?.length)throw Error('No teacher rows detected. Adjust the crop or enter the printed rows manually.');
      next.teacherSource=source??await fileData(file);
      next.teachers=result.teachers.map(t=>({...t,versionId:next.id,status:'review'}));invalidate(next);
    }else{setDayScan(next,index,result);next.photos[index]=await fileData(file)}
    if(controller.signal.aborted)throw new DOMException('Cancelled','AbortError');
    draft.version=next;
    try{await persist()}catch(e){draft.version=v;throw e}
    close();editor();return true;
  }catch(error){
    close();editor();
    if(error.name==='AbortError'){toast(T('Scan cancelled.','Уншилт цуцлагдлаа.'));return false}
    if(!ready||kind==='teachers'){toast(error.message);return false}
    modal(T('Weekday scan failed','Өдрийн зургийг уншиж чадсангүй'),notice(error.message)+'<p>'+T('Keep the current weekday, or create an empty grid from this photo. Every manual cell starts marked for verification.','Одоогийн мэдээллийг хэвээр үлдээх эсвэл энэ зурагт хоосон хүснэгт үүсгэнэ үү. Нүд бүрийг нягтлах шаардлагатай гэж тэмдэглэнэ.')+'</p><div class="actions">'+btn('keepDay',T('Keep current day','Өдрийг хэвээр үлдээх'))+btn('manualDay',T('Enter weekday manually','Гараар оруулах'))+'</div>');
    bind('keepDay',close);
    bind('manualDay',async()=>{
      const next=clone(v),periods=next.days[index].periods;
      const cells=next.teachers.flatMap(t=>periods.map(p=>({row:t.row,period:p.id,raw:'',category:'Standard',status:'review'})));
      setDayScan(next,index,{periods,cells});next.photos[index]=await fileData(file);draft.version=next;
      try{await persist()}catch(e){draft.version=v;throw e}
      close();day=index;view='review';filter='all';editor();
    });
    return false;
  }
  finally{controller=null;$('close').onclick=close;$('dialog').oncancel=null}
}
function weekdayStage(){
  const v=current();
  $('editStage').innerHTML='<h2>'+T('Weekday photos','Өдрийн зургууд')+'</h2><p>'+T('Each photo uses this timetable’s confirmed teacher rows. Choose one day or queue several photos.','Зургийг энэ хуваарийн баталсан багшийн мөртэй тулгана. Нэг эсвэл хэд хэдэн зураг сонгоно уу.')+'</p><div class="tools">'+label(T('Select a batch','Олон зураг сонгох'),imageInput('batch',true))+'</div>'+
    v.days.map((d,i)=>'<article class="version"><div><h3>'+schoolDay(i)+'</h3><small>'+(!d.scanned?T('Awaiting photo','Зураг хүлээж байна'):d.reviewed?T('Reviewed','Нягталсан'):T('Scanned · review pending','Уншсан · нягтлах'))+'</small></div><div class="tools">'+(v.photos[i]?btn('photo'+i,T('View photo','Зураг харах'),'image')+btn('rescan'+i,T('Rescan','Дахин унших'),'scan'):'')+(i===0?btn('reuse',T('Use teacher photo','Багшийн зураг ашиглах')):'')+'<label class="btn filebtn">'+icon('upload')+T('Choose photo','Зураг сонгох')+imageInput('day'+i)+'</label></div></article>').join('')+
    '<div class="actions">'+btn('goReview',T('Review schedule','Хуваарь нягтлах'),'right',true)+'</div>';
  const replace=async(file,i,reader)=>{if(v.days[i].scanned&&!confirm(T('Replace this weekday’s cells after a successful scan?','Амжилттай уншсаны дараа энэ өдрийн нүднүүдийг солих уу?')))return false;return scan(file,'day',i,reader)};
  for(let i=0;i<v.days.length;i++){
    $('day'+i).onchange=run(async e=>{if(e.target.files[0])await replace(e.target.files[0],i)});
    bind('photo'+i,()=>showPhoto(v.photos[i],schoolDay(i)));bind('rescan'+i,async()=>replace(await asFile(v.photos[i]),i));
  }
  bind('reuse',async()=>replace(await asFile(v.teacherSource),0));
  $('batch').onchange=run(async e=>{
    const files=[...e.target.files];if(!files.length)return;if(files.length>v.days.length)throw Error(T('Choose at most one photo per school day.','Өдөр бүрд нэг зураг сонгоно уу.'));
    const {checkPhotoFile,withWeekdayScanner}=await import('./scanner.js');
    for(const file of files)await checkPhotoFile(file);
    modal(T('Assign photos to weekdays','Зургийн гараг сонгох'),files.map((f,i)=>label(f.name,'<select id="assign'+i+'">'+options(v.days.map((_,j)=>j),i,schoolDay)+'</select>')).join('')+'<div class="actions">'+btn('batchStart',T('Scan photos','Зураг унших'),'scan',true)+'</div>');
    bind('batchStart',async()=>{
      const indices=files.map((_,i)=>+control('assign'+i).value);
      if(new Set(indices).size!==files.length)throw Error('Choose each weekday only once.');
      close();
      await withWeekdayScanner(async reader=>{
        for(const [i,file] of files.entries())if(!await replace(file,indices[i],reader))break;
      });
    });
  });
  bind('goReview',()=>{view='review';editor()});
}


function reviewStage(){
  const v=current(), d=v.days[day], rows=new Map(v.teachers.map(t=>[t.row,t]));
  const count=d.cells.filter(c=>needsReview(v,c)).length,urgent=d.cells.filter(priority);
  const cells=filter==='priority'?urgent:d.cells.filter(c=>filter==='all'||(filter==='review'?needsReview(v,c):c.raw||c.classes.length));
  $('editStage').innerHTML='<div class="between"><h2>'+T('Review schedule','Хуваарь нягтлах')+'</h2><div class="tools">'+btn('lunch',T('Lunch settings','Үдийн завсарлага'))+btn('periods',T('Period times','Цагийн хуваарь'))+'</div></div><div class="daytabs">'+v.days.map((_,i)=>'<button data-rday="'+i+'" aria-pressed="'+(day===i)+'">'+schoolDay(i)+(v.days[i].reviewed?' ✓':'')+'</button>').join('')+'</div>'+
    (d.scanned?'<div class="reviewtop"><div>'+label(T('Show cells','Харагдах нүд'),'<select id="filter">'+options(['review','priority','filled','all'],filter,s=>({priority:T('Check OCR first','Эхлээд шалгах')+' ('+urgent.length+')',review:T('Needs verification','Нягтлах шаардлагатай')+' ('+count+')',filled:T('All entries','Бүх бичлэг'),all:T('Full grid','Бүх нүд')}[s]))+'</select>')+'</div><div class="tools">'+photoButton('rawPhoto',T('Source photo','Эх зураг'))+btn('addCell',T('Add lesson','Хичээл нэмэх'),'plus')+'</div></div><div class="scroll"><table class="reviewtable"><thead><tr>'+[T('Row','Мөр'),T('Period','Цаг'),T('Teacher / subject','Багш / хичээл'),T('Class','Анги'),T('Room','Өрөө'),T('Source','Эх'),T('Verification','Нягтлалт'),''].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+cells.map(c=>'<tr><td>'+c.row+'</td><td>'+esc(c.period)+'</td><td>'+esc(rows.get(c.row)?.name)+'<small>'+esc(curriculumSubject(c.category,subject(c.subjectOverride||rows.get(c.row)?.subject)))+'</small></td><td>'+esc(c.classes.join(', '))+'</td><td>'+esc(c.room)+'</td><td>'+esc(c.original||'—')+evidence(c)+'</td><td>'+esc(needsReview(v,c)?incoming():status('verified'))+'</td><td><button class="btn" data-cellid="'+esc(c.id)+'">'+T('Edit','Засах')+'</button></td></tr>').join('')+'</tbody></table></div>'+
    (!cells.length?'<p>'+T('No matching cells.','Тохирох нүд байхгүй.')+'</p>':'')+'<div class="actions">'+btn('reviewDay',d.reviewed?T('Day reviewed ✓','Өдрийг нягталсан ✓'):T('Mark day reviewed','Өдрийг нягталсан гэж тэмдэглэх'),'check')+'</div>':
    notice(T('Scan this weekday before reviewing its lessons.','Энэ өдрийн хичээлийг нягтлахын өмнө зургийг уншуулна уу.')))+
    '<hr><div class="between"><small>'+v.days.filter(d=>d.reviewed).length+'/'+v.days.length+' '+T('weekdays reviewed','өдрийг нягталсан')+'</small><button class="btn primary" id="publish" '+(v.days.every(d=>d.scanned&&d.reviewed)?'':'disabled')+'>'+T('Save and activate','Хадгалж идэвхжүүлэх')+'</button></div>';
  actionButtons('[data-rday]').forEach(b=>b.onclick=()=>{day=+b.dataset.rday;reviewStage()});
  if($('filter'))$('filter').onchange=e=>{filter=control('filter').value;reviewStage()};
  bind('rawPhoto',()=>showPhoto(v.photos[day],schoolDay(day)));
  bind('addCell',()=>cellDialog(null));
  actionButtons('[data-cellid]').forEach(b=>b.onclick=()=>cellDialog(d.cells.find(c=>c.id===b.dataset.cellid)));
  bind('reviewDay',async()=>{if(count&&!confirm(T('Keep the remaining cells flagged and mark this day as reviewed?','Үлдсэн нүдний тэмдэглэгээг хадгалж өдрийг нягталсан гэж бүртгэх үү?')))return;d.reviewed=true;await persist();reviewStage()});
  bind('lunch',()=>{
    const ids=[...new Set(v.days.flatMap(d=>d.periods.map(p=>p.id)))];
    modal(T('Class lunch periods','Ангийн үдийн завсарлага'),'<div class="formgrid">'+profileFor(v).classes.map((k,i)=>label(k,'<select id="lunch-'+i+'">'+options(['',...ids],v.lunch[k]||'',x=>x||T('Unspecified','Тодорхойгүй'))+'</select>')).join('')+'</div><div class="actions">'+btn('saveLunch',T('Save lunch settings','Хадгалах'),'check',true)+'</div>');
    bind('saveLunch',async()=>{const lunch={};for(const [i,k] of profileFor(v).classes.entries()){const p=control('lunch-'+i).value;if(p)lunch[k]=p}v.lunch=lunch;v.days.forEach(d=>d.reviewed=false);await persist();close();reviewStage()});
  });
  bind('periods',()=>periodDialog(d));
  bind('publish',async()=>{
    await pending;validateVersion(v);
    const total=v.days.reduce((n,d)=>n+d.cells.filter(c=>needsReview(v,c)).length,0);
    if(total&&!confirm(T('Save with '+total+' cells still flagged for verification?','Нягтлах '+total+' нүдтэй хуваарийг хадгалах уу?')))return;
    await commit(v,{draft,base:draft.base});draft=null;await schedulePage();
  });
}
function periodDialog(d) {
  modal(schoolDay(day)+' · '+T('Period times','Цагийн хуваарь'),'<div class="scroll"><table class="formtable"><thead><tr><th>'+T('Period','Цаг')+'</th><th>'+T('Start','Эхлэх')+'</th><th>'+T('End','Дуусах')+'</th></tr></thead><tbody>'+
    d.periods.map((p,i)=>'<tr><td>'+esc(p.id)+'</td><td>'+item('start'+i,p.start,'time','aria-label="Start time"')+'</td><td>'+item('end'+i,p.end,'time','aria-label="End time"')+'</td></tr>').join('')+'</tbody></table></div><div class="actions">'+btn('saveTimes',T('Save times','Цаг хадгалах'),'check',true)+'</div>');
  bind('saveTimes',async()=>{const periods=d.periods.map((p,i)=>({...p,start:control('start'+i).value,end:control('end'+i).value}));if(periods.some(p=>!p.start||!p.end||p.start>=p.end))throw Error('Enter a valid start and end for each period.');d.periods=periods;d.reviewed=false;await persist();close();reviewStage()});
}
function cellDialog(cell) {
  const v=current(),d=v.days[day], c=cell||makeCell(v,v.teachers[0].row,d.periods[0].id,'','Standard','review');
  const teachers=v.teachers.map(t=>t.row);
  const whole=c.scan?.wholeCellText;
  const original=typeof whole==='string' && whole!==c.original?
    '<p>'+T('Whole-cell OCR','Нүдний эх уншилт')+' <b>'+esc(whole||'—')+'</b></p>':'';
  const crop=Array.isArray(c.scan?.bounds)&&Number.isInteger(d.calibration?.turns)?
    '<div class="sourceCrop">'+btn('viewCrop',T('View scanned cell','Уншсан нүдийг харах'))+'</div>':'';
  modal(cell?T('Edit source cell','Нүд засах'):T('Add lesson','Хичээл нэмэх'),'<p>'+schoolDay(day)+(cell?' · '+T('Original text','Эх бичвэр')+' <b>'+esc(c.original||'—')+'</b>':'')+'</p>'+original+crop+'<div class="formgrid">'+
    label(T('Teacher row and subject','Багшийн мөр, хичээл'),'<select id="crow">'+options(teachers,c.row,n=>{const t=v.teachers.find(t=>t.row===n);return n+' · '+t.name+' · '+subject(t.subject)})+'</select>')+
    label(T('Period','Цаг'),'<select id="cperiod">'+options(d.periods.map(p=>p.id),c.period)+'</select>')+
    label(T('Transcribed text','Уншсан бичвэр'),item('craw',c.raw))+label(T('Classes (comma separated)','Ангиуд (таслалаар тусгаарлах)'),item('cclasses',c.classes.join(', ')))+
    label(T('Room','Өрөө'),item('croom',c.room))+label(T('Category','Ангилал'),'<select id="ccat">'+options(CATEGORIES,c.category,k=>category(k,profileFor(v)))+'</select>')+
    label(T('Subject correction (optional)','Хичээлийн нэрийн засвар (сонголтоор)'),item('csubject',c.subjectOverride||''))+
    label(T('Verification','Нягтлалт'),'<select id="cstatus">'+options(['review','verified'],c.status,status)+'</select>')+'</div><div class="actions">'+(cell?btn('removeCell',T('Remove entry','Бичлэг устгах'),'trash'):'')+btn('saveCell',T('Save correction','Засварыг хадгалах'),'check',true)+'</div>');
  bind('viewCrop',async e=>{
    const button=e.currentTarget;
    button.disabled=true;
    try{
      const {sourceCrop}=await import('./scanner.js');
      const canvas=await sourceCrop(await asFile(v.photos[day]),d.calibration,c.scan.bounds);
      canvas.setAttribute('aria-label',T('Original printed cell','Зураг дээрх нүд'));
      if(button.isConnected)button.replaceWith(canvas);
    }catch{
      button.disabled=false;
      if(button.isConnected)toast(T('Open Source photo to check this entry.','Эх зургийг нээж энэ нүдийг шалгана уу.'));
    }
  });
  $('craw').onchange=()=>{const r=parseRaw(control('craw').value,profileFor(v));control('cclasses').value=r.classes.join(', ');control('croom').value=r.room;if(r.ct)control('ccat').value='CT'};
  const patchSlot=(oldCell,updated)=>{
    const previous=oldCell&&{row:oldCell.row,period:oldCell.period};
    if(oldCell)d.cells=d.cells.filter(x=>x.id!==oldCell.id);
    if(updated){
      const blank=d.cells.find(x=>x.row===updated.row && x.period===updated.period && !x.raw && !x.classes.length && x.status==='verified' && !x.original);
      if(blank) d.cells=d.cells.filter(x=>x!==blank);
      d.cells.push(updated);
    }
    if(previous&&!d.cells.some(x=>x.row===previous.row&&x.period===previous.period)){
      const blank=makeCell(v,previous.row,previous.period);
      blank.original=oldCell.original;blank.removed=true;d.cells.push(blank);
    }
    d.reviewed=false;
  };
  bind('saveCell',async()=>{
    const allowed=profileFor(v).classes;
    const names=control('cclasses').value.split(v.schema===3?',':/[,\s]+/).map(k=>k.trim()).filter(Boolean);
    const classes=[...new Set(names.map(name=>allowed.find(k=>k.normalize().toUpperCase()===name.normalize().toUpperCase())))];
    if(classes.includes(undefined))throw Error(T('Use class names from this timetable format.','Энэ загварын ангийн нэрийг ашиглана уу.'));
    const updated={...c,raw:control('craw').value.trim(),row:+control('crow').value,period:control('cperiod').value,classes,room:control('croom').value.trim(),subjectOverride:control('csubject').value.trim(),category:control('ccat').value,status:control('cstatus').value};
    if(updated.category==='Meeting' && classes.length)throw Error('Remove student classes from a staff meeting.');
    if(updated.raw && !classes.length && updated.status==='verified' && !['ASC','Mentoring','Meeting','Other'].includes(updated.category))throw Error('Select a class or keep this cell flagged for verification.');
    patchSlot(cell,updated);await persist();close();reviewStage();
  });
  bind('removeCell',async()=>{if(!confirm(T('Clear this entry from the timetable?','Энэ бичлэгийг хуваариас арилгах уу?')))return;patchSlot(cell,null);await persist();close();reviewStage()});
}
