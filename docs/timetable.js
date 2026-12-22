// Pure timetable operations shared by the editor, OCR importer and downloads.
export const fields = ['day', 'period', 'start_time', 'end_time', 'subject', 'teacher', 'room'];
export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const labels = { day: 'Day', period: 'Period', start_time: 'Start time', end_time: 'End time', subject: 'Subject', teacher: 'Teacher', room: 'Room' };

export function dayName(value) {
  const word = String(value || '').trim().replace(/\.$/, '').toLowerCase();
  return weekdays.find(day => [day.toLowerCase(), day.slice(0, 3).toLowerCase()].includes(word)) || '';
}

export function clockTime(value) {
  const match = String(value || '').trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match || +match[1] > 23 || +match[2] > 59) return '';
  return match[1].padStart(2, '0') + ':' + match[2];
}

export function makeLesson(values = {}) {
  const lesson = {};
  for (const key of fields) lesson[key] = String(values[key] ?? '').trim();
  lesson.day = dayName(lesson.day) || lesson.day;
  return lesson;
}

export function sortLessons(rows) {
  const dayIndex = day => weekdays.includes(day) ? weekdays.indexOf(day) : 7;
  return [...rows].sort((a,b) => dayIndex(a.day) - dayIndex(b.day) ||
    a.day.localeCompare(b.day) || (a.start_time || '99:99').localeCompare(b.start_time || '99:99') ||
    a.period.localeCompare(b.period, undefined, {numeric: true}));
}

export function validate(rows, expectedDays = [], klass = '9A') {
  const warnings = [];
  const report = (ids, message, field = '') => warnings.push({ids, message, field});
  const position = r => [r.day, r.period && 'period ' + r.period, r.subject].filter(Boolean).join(' · ') || 'Untitled lesson';
  for (const r of rows) {
    for (const f of ['day','subject','teacher','room']) {
      if (!r[f]) report([r.id], position(r) + ' — ' + labels[f].toLowerCase() + ' is missing.', f);
    }
    if (!r.period && !r.start_time) report([r.id], position(r) + ' needs a period or a start time.', 'period');
    if ((r.start_time || r.end_time) && (!clockTime(r.start_time) || !clockTime(r.end_time))) {
      report([r.id], position(r) + ' needs both times in 24-hour HH:MM format.', 'start_time');
    } else if (r.start_time && clockTime(r.end_time) <= clockTime(r.start_time)) {
      report([r.id], position(r) + ' ends before or at its start time.', 'end_time');
    }
    if (r.review) report([r.id], position(r) + ' — compare this OCR candidate with its source.', 'review');
  }
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i];
    if (!a.day) continue;
    for (const b of rows.slice(i + 1)) {
      if (a.day.toLowerCase() !== b.day.toLowerCase()) continue;
      const norm = p => p.trim().replace(/^0+(?=\d)/,'').toLowerCase();
      if (a.period && norm(a.period) === norm(b.period))
        report([a.id, b.id], a.day + ' has two entries for period ' + a.period + '. Check overlapping photos or a double booking.', 'period');
      if ([a.start_time,a.end_time,b.start_time,b.end_time].every(clockTime) &&
        clockTime(a.start_time) < clockTime(b.end_time) && clockTime(b.start_time) < clockTime(a.end_time)) {
        report([a.id,b.id], a.day + ' — ' + (a.subject || 'a lesson') + ' and ' + (b.subject || 'another lesson') + ' overlap in time.', 'start_time');
      }
    }
  }
  for (const d of new Set(expectedDays)) {
    if (!rows.some(r => r.day === d)) report([], d + ' appears in the source, but has no ' + klass + ' entries. Check whether it is a free day or a missed lesson.');
  }
  return warnings;
}

// Legacy personal downloads include staff and rooms. Only publicRelease
// produces a student timetable suitable for the publication API.
export function exportText(rows, format, klass = '9A') {
  const clean = sortLessons(rows).map(r => ({class: klass, ...makeLesson(r)}));
  if (format === 'json') return JSON.stringify({schema_version: 1, lessons: clean}, null, 2) + '\n';
  const columns = ['class', ...fields];
  // Protect spreadsheet readers from interpreting user-entered cell formulas.
  const cell = val => {
    let text = String(val);
    if (/^\s*[=+@-]/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  return [columns.join(','), ...clean.map(r => columns.map(k => cell(r[k])).join(','))].join('\r\n') + '\r\n';
}
