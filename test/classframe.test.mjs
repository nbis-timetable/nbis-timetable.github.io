import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {schoolClock} from '../docs/clock.js';
import {classDay, live} from '../docs/public-model.js';
import {canonicalSubject, localizedSubject, publicSubjects, validatePublic} from '../docs/public-schema.js';
import {publicRelease} from '../docs/public-export.js';
import {parseRaw, setDayScan, validateVersion} from '../docs/model.js';
import {exportVersion, photoURL} from '../docs/storage.js';

const readJSON = async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'));
const example = await readJSON('../docs/examples/Classframe-demo.json');
const week = () => structuredClone(example.version);
const studentWeek = () => publicRelease(week());

test('the deployed timetable has the expected public fields', async () => {
  const feed = await readJSON('../docs/timetable.json');
  assert.equal(validatePublic(feed), feed);
});

test('the example restores all five days, with a roster and source sheets', async () => {
  assert.equal(example.format, 'classframe-backup');
  const v = validateVersion(week());
  for (const source of [v.teacherSource, ...v.days.map((_, i) => v.photos[i])]) {
    assert.match(photoURL(source), /^data:image\/png;base64,/);
  }
  assert.deepEqual(JSON.parse(await exportVersion(v)), example);
});

test('each supported label works in both directions, including mixed-case scans', () => {
  assert.equal(localizedSubject('Computer science', 'mn'), 'Компьютерын ухаан');
  assert.equal(localizedSubject('  МАТЕМАТИК ', 'en'), 'Mathematics');
  for (const [en, mn] of Object.entries(publicSubjects)) {
    for (const input of [en, mn]) {
      assert.equal(localizedSubject(input, 'en'), en);
      assert.equal(localizedSubject(input, 'mn'), mn);
    }
  }
});

test('a custom label stays readable in the editor and needs review for publication', async () => {
  const v = week();
  const custom = 'Sample workshop';
  v.teachers[0].subject = custom;
  assert.equal(localizedSubject(custom, 'mn'), custom);
  assert.equal(canonicalSubject(custom), undefined);
  const feed = await publicRelease(v);
  const first = feed.days[0].periods[0];
  assert.ok(first.review.includes('9A'));
  assert.ok(!first.lessons.some(l => l.classes.includes('9A')));
  assert.ok(!JSON.stringify(feed).includes(custom));
});

test('the school export removes private material and keeps the original intact', async () => {
  const v = week();
  v.name = 'PRIVATE_DRAFT';
  v.teachers[0].name = 'PRIVATE_NAME';
  v.days[0].cells[0].room = 'PRIVATE_ROOM';
  v.days[0].cells[0].original = 'PRIVATE_READING';
  v.days[0].cells[0].scan = {wholeCellText:'PRIVATE_FIRST_PASS',confidence:88,method:'subscript'};
  const before = structuredClone(v);
  const feed = validatePublic(await publicRelease(v));
  assert.deepEqual(v, before);
  assert.doesNotMatch(JSON.stringify(feed), /PRIVATE_|data:image|Tutor |teacherSource|versionId/);
  assert.deepEqual(feed.days[0].periods[0].lessons.find(l => l.classes.includes('9A')),
    {subject:'Computer science', category:'Standard', classes:['9A']});
  assert.equal(classDay(feed, 0, '9A')[1].lessons[0].subject, 'Mathematics');
});

test('public validation rejects a private backup and extra fields inside a lesson', async () => {
  assert.throws(() => validatePublic(example), /Invalid public timetable/);
  const feed = await studentWeek();
  feed.days[0].periods[0].lessons[0].teacher = 'Sample only';
  assert.throws(() => validatePublic(feed), /Invalid public timetable/);
});

test('unverified scans stay out of the confirmed lesson list', async () => {
  const v = week();
  const cell = v.days[0].cells.find(c => c.row === 1 && c.period === '1');
  cell.status = 'review';
  const feed = await publicRelease(v);
  assert.equal(classDay(feed, 0, '9A')[0].type, 'review');
  assert.equal(classDay(feed, 0, '9B')[0].type, 'lesson');
});

test('a combined section keeps its room and homeroom suffix', () => {
  assert.deepEqual(parseRaw('10 A/B 302 CT'), {classes:['10A','10B'], room:'302', ct:true});
  assert.deepEqual(parseRaw('unreadable').classes, []);
});

test('a duplicate scan position cannot replace a reviewed day', () => {
  const v = week();
  const oldDay = structuredClone(v.days[0]);
  const scan = structuredClone(oldDay);
  scan.cells[1] = {...scan.cells[0]};
  assert.throws(() => setDayScan(v, 0, scan), /duplicate grid position/);
  assert.deepEqual(v.days[0], oldDay);
});

test('local midnight and school time are independent of the device timezone', () => {
  assert.deepEqual(schoolClock(new Date('2026-12-20T16:00:00Z')), {day:0, time:'00:00', minute:0});
});

test('the live view switches from class to break at the exact end of a lesson', async () => {
  const feed = await studentWeek();
  const first = live(feed, '9A', new Date('2026-12-21T00:00:00Z'));
  assert.equal(first.type, 'lesson');
  assert.equal(first.remaining, 40);
  const gap = live(feed, '9A', new Date('2026-12-21T00:40:00Z'));
  assert.equal(gap.type, 'break');
  assert.equal(gap.untilNext, 5);
  assert.equal(gap.next.lessons[0].subject, 'Mathematics');
});

test('on Sunday at noon, Monday at 08:00 is the next school day', async () => {
  const s = live(await studentWeek(), '9A', new Date('2026-12-20T04:00:00Z'));
  assert.equal(s.type, 'weekend');
  assert.equal(s.nextDay, 0);
  assert.equal(s.untilNext, 20 * 60);
  assert.equal(s.next.lessons[0].subject, 'Computer science');
});

test('lunch is inferred only when exactly one candidate stays free all week', async () => {
  const feed = await studentWeek();
  const period = (id, lessons) => ({
    id, label:id, start:id === '6' ? '11:50' : '12:15',
    end:id === '6' ? '12:30' : '12:55', lessons, review:[]
  });
  const lessons = [{subject:'Chemistry',category:'Standard',classes:['9A']}];
  for (const day of feed.days) day.periods.push(period('6', lessons), period('6-2', []));
  validatePublic(feed);
  assert.equal(classDay(feed, 0, '9A').at(-1).type, 'lunch');
  assert.ok(!classDay(feed, 0, '9B').some(slot => slot.type === 'lunch'));
  feed.lunch['9B'] = '6';
  assert.equal(classDay(feed, 0, '9B').at(-2).type, 'lunch');
});

test('the practice page can pair all 40 private lessons with the correct student entries', async () => {
  const v = week();
  const feed = await publicRelease(v);
  const {classDay:personalDay} = await import('../docs/model.js');
  for (const group of ['9A', '9B']) {
    for (let d = 0; d < 5; d++) {
      const original = personalDay(v, d, group);
      const exported = classDay(feed, d, group);
      assert.equal(original.length, 4);
      assert.equal(exported.length, 4);
      original.forEach((slot, index) => {
        const shared = exported[index];
        assert.equal(slot.lessons.length, 1);
        assert.equal(shared.lessons.length, 1);
        assert.equal(slot.start, shared.start);
        assert.equal(slot.end, shared.end);
        const source = slot.lessons[0].teacher.subject;
        for (const language of ['en', 'mn']) {
          assert.equal(localizedSubject(source, language), localizedSubject(shared.lessons[0].subject, language));
        }
      });
    }
  }
});
