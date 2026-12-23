import {startOffline} from './offline.js';
startOffline();
// Only the default viewer reads the shared feed. The generator writes to this browser.
const route = new URLSearchParams(location.search);
try {
  localStorage.removeItem('classframe.workspace');
} catch {
  // The shared timetable remains available when browser storage is disabled.
}
// An explicit school link always goes through the access check, even if the
// query also contains a personal-library flag.
if (route.has('school') || route.has('schools') || route.has('student')) {
  await import('./school.js');
} else if (route.has('new')) {
  await createForm();
} else if (route.has('library') || route.has('mine')) {
  await import('./generator.js');
} else {
  await import('./school.js');
}

async function createForm(){
  const {T, $, label, btn, savePrefs, run} = await import('./ui.js');
  const {profileFields, readProfile} = await import('./profile-form.js');
  const {NBIS}=await import('./profile.js');
  // Keep the familiar grid as a starting point without giving a new school
  // NBIS's translated name or its class-specific lunch assignment.
  const source=route.has('custom') && location.hash.slice(1);
  let template={...NBIS,name:'',nameMn:'',lunch:{}};
  if(source){
    const {openStudent}=await import('./student-library.js');
    try{template=(await openStudent(source)).profile}
    catch{location.replace('?schools');return}
  }
  savePrefs();
  $('main').innerHTML = '<form class="panel"><h1>' + T('New timetable', 'Шинэ хуваарь') + '</h1>' +
    '<p>'+T('This personal draft stays in this browser. Publishing a student timetable is a separate step.',
      'Энэ хувийн ноорог зөвхөн энэ хөтөчид хадгалагдана. Сурагчийн хуваарийг тусад нь нийтэлнэ.')+'</p>'+
    label(T('Version name', 'Хувилбарын нэр'), '<input name="name" required>') +
    '<label class="check"><input type="checkbox" id="customFormat"> '+
    (source?T('Use this school format','Энэ сургуулийн загварыг ашиглах'):
      T('Customize the NBIS format for another school','NBIS загварыг өөр сургуульд тохируулах'))+'</label>'+
    '<fieldset id="formatFields" class="format" hidden disabled>'+profileFields(template)+'</fieldset>'+
    '<div class="actions"><button class="btn primary" type="submit">' +
    T('Save draft and open library', 'Нооргийг хадгалж санг нээх') + '</button>' +
    btn('cancel', T('Cancel', 'Цуцлах')) + '</div></form>';
  $('cancel').onclick = () => location.assign('?library');
  const custom=$('customFormat');
  custom.onchange=()=>{$('formatFields').disabled=$('formatFields').hidden=!custom.checked};
  custom.checked=route.has('custom');
  custom.onchange();
  const form = $('main').querySelector('form');
  const input = form.elements.namedItem('name');
  input.oninput = () => input.setCustomValidity('');
  form.onsubmit = run(async event => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) {
      input.setCustomValidity(T('Enter a version name.', 'Хувилбарын нэр оруулна уу.'));
      input.reportValidity();
      return;
    }
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      const {newVersion, uid} = await import('./model.js');
      const {putDraft} = await import('./storage.js');
      const version = newVersion(custom.checked?readProfile():undefined);
      version.name = name;
      await putDraft({key:uid(), base:null, sequence:0, version});
      location.replace('?library');
    } finally {
      submit.disabled = false;
    }
  });
}
