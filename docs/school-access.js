// The browser holds a private school only while the server confirms access.
// Neither the selected school nor a student export is a membership credential.
import {validatePublic} from './public-schema.js';
import {validateProfile} from './profile.js';
import {profileFields,readProfile} from './profile-form.js';
import {$,esc,control,T,schoolTitle,dayLabel,subject,category,options,label,btn,modal,close,bind,toast} from './ui.js';

const roles=['viewer','publisher','admin'];
const roleName=role=>({
  viewer:T('Viewer','Уншигч'),publisher:T('Publisher','Нийтлэгч'),admin:T('Administrator','Админ')
})[role];
const roleSelect=(id,role)=>'<select id="'+id+'">'+options(roles,role,roleName)+'</select>';
const actions=html=>'<div class="actions">'+html+'</div>';
const submit=(id,text)=>'<button class="btn primary" type="submit" id="'+id+'">'+text+'</button>';
const messages=()=>({
  invalid_credentials:T('Check your username and password.','Хэрэглэгчийн нэр, нууц үгээ шалгана уу.'),
  try_later:T('Too many sign-in attempts. Try again later.','Хэт олон оролдлого хийлээ. Дараа дахин оролдоно уу.'),
  sign_in:T('Sign in to see this school.','Энэ сургуулийг харахын тулд нэвтэрнэ үү.'),
  forbidden:T('Your permissions have changed.','Таны эрх өөрчлөгдсөн байна.'),
  not_found:T('This school is unavailable to your account.','Таны бүртгэлээр энэ сургуулийг үзэх боломжгүй.'),
  unavailable:T('Private schools require the Classframe school server.','Хаалттай сургуульд Classframe сервер шаардлагатай.'),
  offline:T('Reconnect to check school access.','Сургуульд хандах эрхээ шалгуулахын тулд дахин холбогдоно уу.'),
  network:T('Could not verify access. Try again.','Хандах эрхийг шалгаж чадсангүй. Дахин оролдоно уу.'),
  account_changed:T('Your account changed. Check the current account and try again.',
    'Бүртгэл солигдлоо. Одоогийн бүртгэлээ шалгаад дахин оролдоно уу.'),
  stale_members:T('The member list changed. Reopen Members and check the current roles.',
    'Гишүүдийн жагсаалт өөрчлөгдлөө. Гишүүдийг дахин нээж эрхийг шалгана уу.'),
  stale_revision:T('The school changed. Review the latest version and try again.','Сургуулийн мэдээлэл өөрчлөгдсөн байна. Шинэ хувилбарыг шалгаад дахин оролдоно уу.'),
  incompatible_schedule:T('The current timetable does not fit. Keep its format or archive it first.',
    'Одоогийн хуваарь тохирохгүй байна. Загварыг хадгалах эсвэл эхлээд хуваарийг архивлана уу.'),
  last_admin:T('Keep at least one active administrator.','Дор хаяж нэг идэвхтэй админ үлдээнэ үү.'),
  draft_failed:T('The draft could not be saved. Check browser storage and try again.',
    'Нооргийг хадгалж чадсангүй. Хөтчийн хадгалах зайг шалгаад дахин оролдоно уу.'),
  invalid_profile:T('Check the school settings.','Сургуулийн тохиргоог шалгана уу.'),
  invalid_schedule:T('Choose a student export matching this school’s classes, days and periods.',
    'Энэ сургуулийн анги, өдөр, цагтай тохирох сурагчийн хуваарийн файлыг сонгоно уу.'),
  too_large:T('Choose a student export under 1 MiB.','1 МиБ-аас бага сурагчийн хуваарь сонгоно уу.')
});

function preview(schedule,profile,previous){
  const periods=schedule.days.flatMap(d=>d.periods);
  const lunch={...profile.lunch,...schedule.lunch};
  const lessons=periods.reduce((sum,p)=>sum+p.lessons.length,0);
  const review=p=>[...new Set([...p.review,...p.lessons.flatMap(l=>l.classes.filter(k=>lunch[k]===p.id))])];
  const flagged=periods.reduce((sum,p)=>sum+review(p).length,0);
  const assigned=new Set(periods.flatMap(p=>p.lessons.flatMap(l=>l.classes)));
  const missing=profile.classes.filter(k=>!assigned.has(k));
  const replacing=previous?'<p>'+T('Currently published','Одоогийн нийтлэл')+' · '+esc(previous.year)+
    ' · '+T('Term ','Улирал ')+esc(previous.term)+' · '+esc(previous.edition.slice(0,8))+'</p>':'';
  return replacing+'<h3>'+T('New timetable','Шинэ хуваарь')+' · '+esc(schedule.year)+' · '+T('Term ','Улирал ')+esc(schedule.term)+'</h3>'+
    '<p>'+lessons+T(' lessons',' хичээл')+' · '+flagged+T(' class periods needing verification',' нягтлах цаг')+'</p>'+
    (missing.length?'<p class="flag">'+T('Classes with no lessons','Хичээлгүй ангиуд')+' · '+esc(missing.join(', '))+'</p>':'')+
    '<p>'+T('Lunch','Үдийн завсарлага')+' · '+esc(Object.entries(lunch).map(([k,id])=>k+' → '+id).join(', ')||'—')+'</p>'+
    schedule.days.map((d,i)=>'<details><summary>'+dayLabel(profile.weekdays[i])+'</summary>'+
      d.periods.map(p=>{
        const check=review(p);
        return '<p><b>'+esc(p.id===p.label?p.id:p.id+' ('+p.label+')')+' · '+esc(p.start+'–'+p.end)+'</b><br>'+
        p.lessons.map(l=>esc(l.classes.join(', ')+' · '+subject(l.subject)+' · '+category(l.category,profile))).join('<br>')+
        (check.length?'<br><span class="flag">'+T('Check ','Нягтлах ')+esc(check.join(', '))+'</span>':'')+
        '</p>';
      }).join('')+'</details>').join('');
}

export function schoolAccess(id,showSchool){
  const enabled=!!document.querySelector('meta[name="classframe-api"][content="./api/"]');
  const privateView=id!==null;
  const bar=$('schoolAccess');
  const channel=enabled && typeof BroadcastChannel==='function'?new BroadcastChannel('classframe-session'):null;
  const path='schools/'+encodeURIComponent(id);
  let session,school,reason=enabled?'':'unavailable',expiry,active=new AbortController();
  let pending=Promise.resolve(),working=0,refreshAgain=false;

  function dismiss(){
    close();
    $('modalContent').replaceChildren();
    $('modalTitle').textContent='';
    $('toast').textContent='';
    $('toast').hidden=true;
  }
  function reset(code){
    active.abort();
    active=new AbortController();
    clearTimeout(expiry);
    session=school=undefined;
    reason=code;
    refreshAgain=false;
    dismiss();
    render();
    if(privateView)showSchool(null,messages()[code]);
  }
  async function request(signal,resource,method='GET',body,{account=session?.user?.id,ifMatch}={}){
    const controller=new AbortController(),abort=()=>controller.abort();
    signal.throwIfAborted();
    const timer=setTimeout(abort,15000);
    signal.addEventListener('abort',abort,{once:true});
    try{
      const response=await fetch('./api/'+resource,{
        method,signal:controller.signal,credentials:'same-origin',cache:'no-store',redirect:'error',
        headers:{
          ...(account && resource!=='session'?{'X-Classframe-Account':account}:{}),
          ...(ifMatch?{'If-Match':ifMatch}:{}),
          ...(body?{'Content-Type':'application/json'}:{})
        },body:body?JSON.stringify(body):undefined
      });
      const result=await response.json();
      signal.throwIfAborted();
      if(!response.ok)throw Object.assign(Error(),{code:result.error});
      if(resource==='session' && method==='GET'){
        clearTimeout(expiry);
        // Use the service's clock even if the device clock is ahead.
        const now=Date.parse(response.headers.get('Date'))||Date.now();
        if(result.user)expiry=setTimeout(()=>reset('sign_in'),Math.max(0,result.user.expiresAt-now));
      }
      return result;
    }finally{
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
    }
  }
  async function load(signal){
    const account=await request(signal,'session');
    let next;
    const membership=account.schools.find(s=>s.id===id);
    if(privateView && account.user && membership){
      // The authenticated membership list is always fresh. Reuse the in-memory
      // snapshot only for the same account, school, role and unchanged revision.
      if(session?.user?.id===account.user.id && school?.id===id &&
         school.revision===membership.revision && school.role===membership.role)next=school;
      else{
        next=await request(signal,path,'GET',undefined,{account:account.user.id});
        if(next.id!==id || !roles.includes(next.role))throw Error();
        validateProfile(next.profile);
        if(next.schedule)validatePublic(next.schedule,next.profile);
      }
    }
    signal.throwIfAborted();
    const code=next?'':account.user?'not_found':'sign_in';
    const changed=session?.user?.id!==account.user?.id || school?.revision!==next?.revision ||
      school?.role!==next?.role || reason!==code;
    const update=changed || JSON.stringify(session)!==JSON.stringify(account);
    if(changed && (school || session?.user || account.user))dismiss();
    session=account;
    school=next;
    reason=code;
    if(update)render();
    if(privateView && changed)showSchool(school,messages()[reason]);
  }

  // Serialize refreshes with edits. Invalidate pending fetches, file reads
  // and dialogs together on account changes, offline events and navigation.
  async function execute(signal,task,button){
    try{
      if(signal.aborted || button && !button.isConnected)return;
      await task(signal);
    }catch(error){
      if(signal.aborted)return;
      const {code}=error;
      if(['stale_revision','forbidden','not_found','sign_in','account_changed','stale_members'].includes(code)){
        reset(code);
        // Clear sensitive views first. Re-check before displaying the error
        // so a successful refresh cannot immediately hide the conflict.
        if(task!==load && navigator.onLine){
          const current=active.signal;
          try{await load(current)}
          catch{
            if(!current.aborted)reset('network');
            return;
          }
        }
      }else if(!code || !Object.hasOwn(messages(),code))reset('network');
      if(code && Object.hasOwn(messages(),code) && (!privateView||reason!==code))toast(messages()[code]);
    }finally{
      if(button)button.disabled=false;
      working--;
      if(!working && refreshAgain){refreshAgain=false;refresh()}
    }
  }
  function run(task,button){
    const {signal}=active;
    if(button)button.disabled=true;
    working++;
    pending=pending.then(()=>execute(signal,task,button));
    return pending;
  }
  function refresh(){
    if(!enabled || !navigator.onLine)return;
    if(working){refreshAgain=true;return}
    return run(load);
  }
  function render(){
    bar.hidden=!enabled;
    if(!enabled)return;
    const user=session?.user;
    const schools=session?.schools||[];
    const selected=school?.id??'';
    const picker=label(T('School','Сургууль'),'<select id="schoolSelect">'+
      (privateView&&!school?'<option selected disabled>'+T('Choose a school','Сургууль сонгох')+'</option>':'')+
      '<option value="">'+T('NBIS · Public','NBIS · Нээлттэй')+'</option>'+
      schools.map(s=>'<option value="'+esc(s.id)+'" '+(s.id===selected?'selected':'')+'>'+
        esc(schoolTitle(s)+' · '+s.id)+'</option>').join('')+'</select>');
    const admin=school?.role==='admin';
    bar.innerHTML='<div class="tools">'+(privateView||user?picker:'<span class="schoolname">'+
      T('NBIS · Public timetable','NBIS · Нээлттэй хуваарь')+'</span>')+
      (school?'<span class="pill">'+roleName(school.role)+'</span>':'')+'</div><div class="tools">'+
      (school?btn('schoolSettings',admin?T('School settings','Сургуулийн тохиргоо'):T('School details','Сургуулийн мэдээлэл'),'cap'):'')+
      (admin?btn('schoolMembers',T('Members','Гишүүд')):'')+
      (admin||school?.role==='publisher'?btn('publishSchool',T('Publish timetable','Хуваарь нийтлэх'),'upload',true):'')+
      (user?btn('account',user.username,'shield')+btn('signOut',T('Sign out','Гарах')):
        reason==='network'||reason==='offline'?btn('retryAccess',T('Retry connection','Дахин холбогдох')):
        btn('signIn',T('Sign in','Нэвтрэх'),'shield'))+'</div>';
    if($('schoolSelect'))$('schoolSelect').onchange=()=>{
      const selected=control('schoolSelect').value;
      reset('');
      location.assign(selected?'?school='+encodeURIComponent(selected):'?default');
    };
    if($('retryAccess'))$('retryAccess').disabled=!navigator.onLine;
    bind('retryAccess',refresh);
    bind('signIn',signIn);
    bind('signOut',e=>run(signOut,e.currentTarget));
    bind('schoolSettings',settings);
    bind('schoolMembers',e=>run(members,e.currentTarget));
    bind('publishSchool',publish);
    bind('account',()=>modal(T('My account','Миний бүртгэл'),'<h3>'+esc(user.username)+'</h3>'+
      label(T('Account ID','Бүртгэлийн дугаар'),'<input readonly id="accountId" value="'+esc(user.id)+'">')+
      '<p>'+T('Give this ID to a school administrator to request access. Your personal library stays on this device.',
        'Сургуулийн админд энэ дугаарыг өгч эрх авна уу. Хувийн сан энэ төхөөрөмжид үлдэнэ.')+'</p>'));
  }
  function signIn(){
    modal(T('School sign-in','Сургуульд нэвтрэх'),'<form id="loginForm" class="accessForm">'+
      label(T('Username','Хэрэглэгчийн нэр'),'<input required id="username" autocomplete="username" maxlength="64" autocapitalize="none">')+
      label(T('Password','Нууц үг'),'<input required type="password" id="password" maxlength="256" autocomplete="current-password">')+
      '<small>'+T('Use the account issued by your school. Your personal library stays in this browser.',
        'Сургуулиас олгосон бүртгэлээр нэвтэрнэ үү. Хувийн сан энэ хөтөчид үлдэнэ.')+'</small>'+
      actions(submit('login',T('Sign in','Нэвтрэх')))+'</form>');
    $('username').focus();
    $('loginForm').onsubmit=e=>{
      e.preventDefault();
      run(async signal=>{
        const password=control('password').value;
        control('password').value='';
        await request(signal,'session','POST',{username:control('username').value,password});
        dismiss();
        channel?.postMessage('change');
        await load(signal);
        if(!privateView && !session.schools.length)toast(T('No memberships yet. Share your account ID with your school.',
          'Харьяалагдах сургууль алга. Бүртгэлийн дугаараа сургуулийн админд өгнө үү.'));
      },$('login'));
    };
  }
  async function signOut(signal){
    try{await request(signal,'session','DELETE')}
    catch(error){
      if(signal.aborted)return;
      reset('network');
      toast(T('Sign-out could not be confirmed. Reconnect and sign out before sharing this browser.',
        'Гарсан эсэхийг баталгаажуулж чадсангүй. Бусдад ашиглуулахаас өмнө дахин холбогдож гарна уу.'));
      return;
    }
    reset('sign_in');
    channel?.postMessage('change');
  }

  // Only an explicit save copies the approved school format into the
  // personal library. Never copy a membership, school ID or live schedule.
  function newDraft(){
    if(!school)return;
    const {revision,profile}=school;
    modal(T('New personal draft','Шинэ хувийн ноорог'),'<form id="schoolDraft" class="accessForm">'+
      '<h3>'+esc(schoolTitle(profile)+' · '+id)+'</h3><p>'+
      T('Copy this school’s class names, calendar and bell times into a blank draft. The copy stays in this browser after sign-out. Use a private browser profile.',
        'Сургуулийн анги, гараг, цагийн тохиргоог хоосон ноорогт хуулна. Гарсны дараа ч энэ хөтөчид хадгалагдана. Хувийн хөтөч ашиглана уу.')+'</p>'+
      label(T('Version name','Хувилбарын нэр'),'<input required id="draftName" maxlength="120">')+
      actions(submit('copyFormat',T('Save draft on this device','Энэ төхөөрөмжид ноорог хадгалах')))+'</form>');
    const form=$('schoolDraft'),button=$('copyFormat'),name=control('draftName');
    name.focus();
    form.onsubmit=e=>{
      e.preventDefault();
      const title=name.value.trim();
      if(!title){name.focus();return}
      if(button.disabled)return;
      run(async signal=>{
        const [{newVersion,uid},{putDraft}]=await Promise.all([import('./model.js'),import('./storage.js')]);
        const current=await request(signal,path+'/profile');
        if(current.id!==id || current.revision!==revision)throw Object.assign(Error(),{code:'stale_revision'});
        if(!form.isConnected || !$('dialog').open)return;
        const version=newVersion(current.profile);
        version.name=title;
        try{await putDraft({key:uid(),base:null,sequence:0,version})}
        catch{throw Object.assign(Error(),{code:'draft_failed'})}
        if(!signal.aborted && form.isConnected)location.assign('?library');
      },button);
    };
  }

  function settings(){
    const admin=school.role==='admin';
    modal(schoolTitle(school.profile),'<form id="schoolForm" autocomplete="off"><fieldset class="format" '+(admin?'':'disabled')+'>'+
      profileFields(school.profile)+'</fieldset>'+
      '<p>'+T('Bell times and lunch are defaults. Published times and explicit lunch assignments take precedence.',
        'Хичээл, үдийн завсарлагын үндсэн цаг. Нийтэлсэн цаг ба үдийн завсарлагыг түрүүлж ашиглана.')+'</p>'+
      (admin && school.schedule?'<label class="check"><input id="archive" type="checkbox"> '+
        T('Archive the current timetable and leave this school without a published schedule.',
          'Одоогийн хуваарийг архивлаж, сургуулийг нийтэлсэн хуваарьгүй болгох.')+'</label>':'')+
      (admin?actions(submit('saveSchool',T('Save school settings','Тохиргоог хадгалах'))):'')+'</form>',true);
    $('schoolForm').onsubmit=e=>{
      e.preventDefault();
      if(!admin)return;
      let profile;
      try{profile=readProfile()}catch(error){toast(error.message);return}
      const archive=!!$('archive')?.checked;
      run(async signal=>{
        await request(signal,path+'/profile','PUT',{revision:school.revision,profile,archive});
        await load(signal);
        toast(T('School settings saved.','Тохиргоог хадгаллаа.'));
      },$('saveSchool'));
    };
  }

  async function members(signal){
    const result=await request(signal,path+'/members');
    modal(T('Members','Гишүүд')+' · '+schoolTitle(school.profile),'<p>'+
      T('Viewers can read. Publishers can also publish. Administrators can change settings and manage members.',
        'Уншигч үзнэ. Нийтлэгч хуваарь нийтэлнэ. Админ тохиргоо, гишүүдийг удирдана.')+'</p>'+
      '<div class="memberList">'+result.members.map((member,i)=>
        '<article class="version"><div><h3>'+esc(member.username)+'</h3><small>'+
        (member.active?roleName(member.role):T('Disabled','Идэвхгүй'))+'</small></div><div class="tools">'+
        (member.active?label(T('Role','Эрх'),roleSelect('role'+i,member.role))+btn('saveRole'+i,T('Save','Хадгалах')):'')+
        btn('removeMember'+i,T('Remove','Хасах'))+'</div></article>').join('')+'</div>'+
      '<form id="addMember" class="accessForm"><h3>'+T('Add an existing account','Бүртгэлтэй хэрэглэгч нэмэх')+'</h3>'+
      label(T('Account ID','Бүртгэлийн дугаар'),'<input required id="memberId" autocomplete="off" maxlength="36">')+
      label(T('Role','Эрх'),roleSelect('newRole','viewer'))+actions(submit('grantMember',T('Add member','Гишүүн нэмэх')))+'</form>',true);
    function change(id,role,button){
      if(!/^[0-9a-f-]{36}$/.test(id)){toast(T('Check the account ID.','Бүртгэлийн дугаарыг шалгана уу.'));return}
      run(async current=>{
        try{
          await request(current,path+'/members/'+id,role?'PUT':'DELETE',role?{role}:undefined,{ifMatch:result.etag});
        }
        catch(error){
          if(error.code!=='not_found')throw error;
          await load(current);
          if(school?.role==='admin')toast(T('Check the account ID and whether the account is active.',
            'Бүртгэлийн дугаар болон идэвхтэй эсэхийг шалгана уу.'));
          return;
        }
        if(id===session.user.id) dismiss();
        channel?.postMessage('refresh');
        await load(current);
        if(school?.role==='admin' && $('addMember') && $('dialog').open)await members(current);
        toast(T('Membership updated.','Гишүүнчлэлийг шинэчиллээ.'));
      },button);
    }
    result.members.forEach((member,i)=>{
      bind('saveRole'+i,e=>change(member.id,control('role'+i).value,e.currentTarget));
      bind('removeMember'+i,e=>{
        if(confirm(T('Remove this member from this school?','Энэ гишүүнийг сургуулиас хасах уу?')))change(member.id,null,e.currentTarget);
      });
    });
    $('addMember').onsubmit=e=>{
      e.preventDefault();
      const id=control('memberId').value.trim().toLowerCase();
      if(result.members.some(m=>m.id===id)){toast(T('Already a member. Use the role selector above.','Гишүүн байна. Дээрх эрх сонголтыг ашиглана уу.'));return}
      change(id,control('newRole').value,$('grantMember'));
    };
  }

  function publish(){
    const {revision,profile,schedule:previous}=school;
    modal(T('Publish to ','Нийтлэх сургууль · ')+schoolTitle(profile)+' · '+id,'<p>'+
      T('Choose “Export student timetable” in My timetables. Private backups and photos stay on this device.',
        'Миний хуваариас “Сурагчийн хуваарь татах” сонгоно уу. Хувийн нөөц, зураг энэ төхөөрөмжид үлдэнэ.')+'</p>'+
      label(T('Student timetable (.json)','Сурагчийн хуваарь (.json)'),'<input id="studentFile" type="file" accept=".json,application/json">')+
      '<section id="studentPreview" aria-live="polite"></section>',true);
    const input=$('studentFile'),mount=$('studentPreview');
    input.onchange=async()=>{
      const file=input.files[0];
      mount.replaceChildren();
      if(!file)return;
      if(file.size>1024*1024){toast(messages().too_large);return}
      let schedule;
      try{
        schedule=validatePublic(JSON.parse(await file.text()),profile);
      }catch{
        if(input.isConnected && input.files[0]===file)toast(messages().invalid_schedule);
        return;
      }
      if(!input.isConnected || input.files[0]!==file || !$('dialog').open)return;
      const body={revision,schedule};
      if(new Blob([JSON.stringify(body)]).size>1024*1024){toast(messages().too_large);return}
      mount.innerHTML=preview(schedule,profile,previous)+
        '<label class="check"><input type="checkbox" id="publishCheck"> '+
        T('I reviewed this student timetable for ','Энэ сургуулийн сурагчийн хуваарийг нягталлаа · ')+
        '<b>'+esc(schoolTitle(profile)+' ('+id+')')+'</b></label>'+
        actions(btn('confirmPublish',T('Publish for members','Гишүүдэд нийтлэх'),'upload',true));
      const button=$('confirmPublish'),check=$('publishCheck');
      button.disabled=true;
      check.onchange=()=>{button.disabled=!check.checked};
      bind('confirmPublish',async()=>{
        if(!check.checked || input.files[0]!==file)return;
        input.disabled=check.disabled=true;
        try{
          await run(async signal=>{
            await request(signal,path+'/schedule','PUT',body);
            await load(signal);
            toast(T('Timetable published.','Хуваарийг нийтэллээ.'));
          },button);
        }finally{
          input.disabled=check.disabled=false;
        }
      });
    };
  }

  if(channel)channel.onmessage=e=>{
    if(e.data==='change')reset('sign_in');
    refresh();
  };
  window.addEventListener('offline',()=>{if(enabled)reset('offline')});
  window.addEventListener('pagehide',()=>{if(enabled)reset('')});
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  if(!enabled || !navigator.onLine)reset(enabled?'offline':'unavailable');
  else render();
  return {refresh,newDraft,redraw(){
    render();
    if(privateView)showSchool(school,messages()[reason]);
  }};
}
