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
  if (typeof label === 'string') return subjectNames.get(label.trim().toLowerCase());
}

export function localizedSubject(label, language) {
  const en = canonicalSubject(label);
  if (!en) return label;
  return language === 'mn' ? publicSubjects[en] : en;
}

export const publicCategories = ['Standard','Checkpoint','IGCSE','AS & A Level','ASC','CT','Mentoring','Other','ЭМ'];
export const CLASSES = Array.from({length:7},(_,i)=>[i+6+'A',i+6+'B']).flat();
const validPeriod=s=>typeof s==='string' && /^\d{1,2}(?:-\d{1,2})?$/.test(s);
const validTime=s=>typeof s==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
function requireValue(condition){if(!condition)throw Error('Invalid public timetable. Check the approved fields and period definitions.')}
function exactKeys(obj,keys){
  requireValue(obj && typeof obj==='object' && !Array.isArray(obj));
  requireValue(Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k)));
}
function classes(values){
  requireValue(Array.isArray(values) && values.length<=CLASSES.length && new Set(values).size===values.length && values.every(c=>CLASSES.includes(c)));
}
export function validatePublic(v){
  exactKeys(v,['schema','year','term','edition','days','lunch']);
  requireValue(v.schema===1 && typeof v.year==='string' && /^\d{4}[–-]\d{4}$/.test(v.year) && typeof v.term==='string' && /^\d{1,2}$/.test(v.term));
  requireValue(typeof v.edition==='string' && /^[0-9a-f]{12}$/.test(v.edition) && Array.isArray(v.days) && v.days.length===5);
  requireValue(v.lunch && typeof v.lunch==='object' && !Array.isArray(v.lunch));
  for(const [klass,id] of Object.entries(v.lunch))requireValue(CLASSES.includes(klass)&&validPeriod(id));
  for(const day of v.days){
    exactKeys(day,['periods']);const ids=new Set();
    requireValue(Array.isArray(day.periods) && day.periods.length>0 && day.periods.length<=50);
    for(const p of day.periods){
      exactKeys(p,['id','label','start','end','lessons','review']);
      requireValue(validPeriod(p.id)&&validPeriod(p.label)&&!ids.has(p.id)&&validTime(p.start)&&validTime(p.end)&&p.start<p.end);
      ids.add(p.id);classes(p.review);requireValue(Array.isArray(p.lessons));
      for(const lesson of p.lessons){
        exactKeys(lesson,['subject','category','classes']);
        requireValue(typeof lesson.subject==='string' && Object.hasOwn(publicSubjects,lesson.subject) && publicCategories.includes(lesson.category));
        classes(lesson.classes);requireValue(lesson.classes.length>0);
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
