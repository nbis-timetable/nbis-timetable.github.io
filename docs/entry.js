import {startOffline} from './offline.js';
startOffline();
// Only the default viewer reads the shared feed. The generator writes to this browser.
const route = new URLSearchParams(location.search);
try {
  localStorage.removeItem('classframe.workspace');
} catch {
  // The shared timetable remains available when browser storage is disabled.
}
if (route.has('new')) {
  const {T, $, label, btn, savePrefs, run} = await import('./ui.js');
  savePrefs();
  $('main').innerHTML = '<form class="panel"><h1>' + T('New timetable', 'Шинэ хуваарь') + '</h1>' +
    label(T('Version name', 'Хувилбарын нэр'), '<input name="name" required>') +
    '<div class="actions"><button class="btn primary" type="submit">' +
    T('Save draft and open library', 'Нооргийг хадгалж санг нээх') + '</button>' +
    btn('cancel', T('Cancel', 'Цуцлах')) + '</div></form>';
  $('cancel').onclick = () => location.assign('?library');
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
      const version = newVersion();
      version.name = name;
      await putDraft({key:uid(), base:null, sequence:0, version});
      location.replace('?library');
    } finally {
      submit.disabled = false;
    }
  });
} else if (route.has('library') || route.has('mine')) {
  await import('./generator.js');
} else {
  await import('./school.js');
}
