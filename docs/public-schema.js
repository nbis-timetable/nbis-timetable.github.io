import {NBIS,exactFields,validTime} from './profile.js';

// Only these public labels can cross from a private timetable into the student feed.
export const publicSubjects = Object.freeze({
  Business:'Бизнес',Art:'Урлаг',
  'Mongolian language':'Монгол хэл','History social science':'Түүх, нийгмийн ухаан',Geography:'Газар зүй',
  'English language':'Англи хэл','Chinese language':'Хятад хэл','Japanese language':'Япон хэл',
  'Art design':'Урлаг, дизайн','Physical education':'Биеийн тамир','Business studies':'Бизнес судлал',
  Music:'Хөгжим',ICT:'МХТ',Mathematics:'Математик',Chemistry:'Хими',Physics:'Физик',Biology:'Биологи',
  'Computer science':'Компьютерын ухаан',Reading:'Унших',History:'Түүх',Literature:'Уран зохиол',
  'Design technology':'Дизайн технологи','Social science':'Нийгэм судлал','Class time':'Ангийн цаг',
  'After-school club':'Дугуйлан',Mentoring:'Зөвлөх цаг',Health:'Эрүүл мэнд'
});

// Look up either language without modifying the source text in a saved scan.
const subjectNames = new Map();
for (const [en, mn] of Object.entries(publicSubjects)) {
  subjectNames.set(en.toLowerCase(), en);
  subjectNames.set(mn.toLowerCase(), en);
}

export function canonicalSubject(label) {
  if (typeof label === 'string') return subjectNames.get(label.normalize('NFKC').replace(/[\u200b\ufeff]/gu,'').trim().replace(/\s+/gu,' ').toLowerCase());
}

export function localizedSubject(label, language) {
  const en = canonicalSubject(label);
  if (!en) return label;
  return language === 'mn' ? publicSubjects[en] : en;
}

export const publicCategories = ['Standard','Checkpoint','IGCSE','AS & A Level','ASC','CT','Mentoring','Other','ЭМ'];
export const CLASSES = NBIS.classes;
const validPeriod=s=>typeof s==='string' && /^\d{1,2}(?:-\d{1,2})?$/.test(s);
function requireValue(condition){if(!condition)throw Error('Invalid public timetable. Check the approved fields and period definitions.')}

// The static NBIS publisher deliberately accepts only the original schema.
// Private publications use a separately authorized profile from the server.
export function validatePublic(v,profile){
  const {weekdays,classes,periods}=profile??NBIS;
  const allowed=new Set(classes),ids=new Set(periods.map(p=>p.id));
  function group(values){
    requireValue(Array.isArray(values) && values.length<=classes.length &&
      new Set(values).size===values.length && values.every(c=>allowed.has(c)));
  }
  requireValue(exactFields(v,['schema','year','term','edition','days','lunch']));
  requireValue(v.schema===1 ? weekdays.join(',')==='0,1,2,3,4' : profile && v.schema===2);
  requireValue(typeof v.year==='string' && /^\d{4}[–-]\d{4}$/.test(v.year) &&
    typeof v.term==='string' && /^\d{1,2}$/.test(v.term));
  requireValue(typeof v.edition==='string' && /^[0-9a-f]{12}$/.test(v.edition) &&
    Array.isArray(v.days) && v.days.length===weekdays.length);
  requireValue(v.lunch && typeof v.lunch==='object' && !Array.isArray(v.lunch));
  for(const [klass,id] of Object.entries(v.lunch))requireValue(allowed.has(klass) && (profile?ids.has(id):validPeriod(id)));
  for(const [i,day] of v.days.entries()){
    requireValue(exactFields(day,v.schema===1?['periods']:['weekday','periods']));
    if(v.schema===2)requireValue(day.weekday===weekdays[i]);
    requireValue(Array.isArray(day.periods) && day.periods.length>0 && day.periods.length<=50);
    const seen=new Set();
    for(const p of day.periods){
      requireValue(exactFields(p,['id','label','start','end','lessons','review']));
      requireValue((profile ? ids.has(p.id) && (p.label===p.id || validPeriod(p.label)) : validPeriod(p.id)&&validPeriod(p.label)) &&
        !seen.has(p.id) && validTime(p.start) && validTime(p.end) && p.start<p.end);
      seen.add(p.id);
      group(p.review);
      requireValue(Array.isArray(p.lessons));
      for(const lesson of p.lessons){
        requireValue(exactFields(lesson,['subject','category','classes']));
        requireValue(typeof lesson.subject==='string' && Object.hasOwn(publicSubjects,lesson.subject) && publicCategories.includes(lesson.category));
        group(lesson.classes);
        requireValue(lesson.classes.length>0);
      }
    }
  }
  return v;
}

export function curriculumSubject(category,subject){
  const prefix=category==='AS & A Level'?'AS/A':['IGCSE','Checkpoint'].includes(category)?category:'';
  const name=subject==='Physical education'?'Physical Education':subject;
  return prefix && !name.startsWith(prefix+' ')?prefix+' '+name:name;
}
