// The practice page reads only the fictional fixture. It never opens the personal library.
import {classDay, DAYS, validateVersion} from './model.js';
import {classDay as studentDay} from './public-model.js';
import {localizedSubject} from './public-schema.js';
import {publicRelease} from './public-export.js';

const get = id => document.getElementById(id);
const set = (id, text) => { get(id).textContent = text; };
const pressed = (element, value) => element.setAttribute('aria-pressed', String(value));
const mnDays = ['Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан'];
let lang = 'en';
let day = 0;
let student = false;
let version, feed;
const tr = (en, mn) => lang === 'mn' ? mn : en;

function render() {
  const group = get('group').value;
  const days = tr(DAYS, mnDays);
  const weekday = days[day];
  document.documentElement.lang = lang;
  document.title = tr('Practice week', 'Жишээ хуваарь') + ' · Classframe';
  pressed(get('en'), lang === 'en');
  pressed(get('mn'), lang === 'mn');
  pressed(get('private'), !student);
  pressed(get('student'), student);
  set('title', tr('Practice week', 'Жишээ хуваарь'));
  set('description', tr(
    'Explore two fictional classes in English or Mongolian. Your own timetables stay untouched.',
    'Хоёр ангийн жишээ хуваарийг монгол, англи хэлээр үзээрэй. Таны хадгалсан хуваарь өөрчлөгдөхгүй.'
  ));
  set('class-label', tr('Class', 'Анги'));
  set('private', tr('Personal view', 'Хувийн хуваарь'));
  set('student', tr('Student export', 'Сурагчийн хуваарь'));
  set('date', weekday + ' · ' + group);
  [...get('days').children].forEach((button, i) => {
    button.textContent = days[i].slice(0, 3);
    button.setAttribute('aria-label', days[i]);
    pressed(button, day === i);
  });

  // Use the same private model and export function as the editor.
  const slots = student ? studentDay(feed, day, group) : classDay(version, day, group);
  const rows = slots.map(slot => {
    const li = document.createElement('li');
    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = slot.start + '–' + slot.end;
    const content = document.createElement('div');
    content.className = 'lesson';
    const lesson = slot.lessons[0];
    const label = student ? lesson.subject : lesson.teacher.subject;
    content.textContent = localizedSubject(label, lang);
    if (!student) {
      const tutor = document.createElement('small');
      tutor.textContent = lesson.teacher.name;
      content.append(tutor);
    }
    li.append(time, content);
    return li;
  });
  get('periods').replaceChildren(...rows);
  set('explanation', student ? tr(
    'The student export keeps subjects, times and class groups. It leaves out tutor names, rooms and source images.',
    'Сурагчийн файлд хичээл, цаг, анги үлдэнэ. Багшийн нэр, өрөө, эх зургийг оруулахгүй.'
  ) : tr(
    'This example includes fictional tutors. Choose Student export to see which details stay private.',
    'Энэ жишээнд зохиомол багшийн нэр ашигласан. «Сурагчийн хуваарь» дээр дарж ямар мэдээлэл үлдэхийг харна уу.'
  ));
  set('source-label', tr('View the practice sheets', 'Жишээ зургийг үзэх'));
  set('source-hint', tr(
    'Match a numbered tutor row to the same row in the day’s grid. Each column represents one period.',
    'Багшийн дугаарыг тухайн өдрийн хүснэгтийн мөртэй тулгаарай. Багана бүр нэг хичээлийн цагийг заана.'
  ));
  const roster = get('roster');
  const sheet = get('sheet');
  roster.alt = version.teachers.map(t => t.row + '. ' + t.name + ' · ' + t.subject).join(', ');
  sheet.alt = weekday + ' · ' + version.teachers.map(t => {
    const cells = version.days[day].cells.filter(c => c.row === t.row);
    return t.name + ' · ' + cells.map(c => c.period + ' ' + (c.raw || '—')).join(', ');
  }).join(' / ');
  if (!student) {
    roster.src = version.teacherSource;
    sheet.src = version.photos[day];
  } else {
    roster.removeAttribute('src');
    sheet.removeAttribute('src');
  }
  get('sources').hidden = student;
  set('try-title', tr('Try the editor', 'Хуваарь засаж үзэх'));
  set('try-text', tr(
    'Download the fictional backup, then open My timetables and choose Import backup. You can edit the lessons or rescan the sample sheets.',
    'Жишээ файлыг татаж, «Миний хуваарь» хэсгээс «Нөөцөөс сэргээх» гэдгийг сонгоорой. Хичээлээ өөрчлөх эсвэл жишээ зургаа дахин уншуулах боломжтой.'
  ));
  set('download', tr('Download practice file', 'Жишээ файл татах'));
  set('library', tr('My timetables →', 'Миний хуваарь →'));
  set('school', tr('School timetable', 'Сургуулийн хуваарь'));
}

try {
  const response = await fetch('./examples/Classframe-demo.json');
  if (!response.ok) throw Error('Example unavailable');
  const backup = await response.json();
  version = validateVersion(backup.version);
  feed = await publicRelease(version);
  for (let i = 0; i < DAYS.length; i++) {
    const button = document.createElement('button');
    button.onclick = () => { day = i; render(); };
    get('days').append(button);
  }
  get('group').onchange = render;
  for (const code of ['en', 'mn']) {
    get(code).onclick = () => { lang = code; render(); };
  }
  get('private').onclick = () => { student = false; render(); };
  get('student').onclick = () => { student = true; render(); };
  render();
  get('status').hidden = true;
  get('demo').hidden = false;
} catch {
  set('status', 'The practice example could not load. Please reload over HTTPS or localhost. Жишээ хуваарийг ачаалж чадсангүй.');
}
