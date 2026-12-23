import {schoolFile,readStudentFile,studentCopy,maxStudentBytes} from '../docs/student-file.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {NBIS,dayIndex,profileFor,validateProfile} from '../docs/profile.js';
import {classDay as publicDay,live as publicLive} from '../docs/public-model.js';
import {liveForDay,schoolClock} from '../docs/clock.js';
import {newVersion,parseRaw,confirmTeachers,setDayScan,validateVersion,live} from '../docs/model.js';
import {publicRelease} from '../docs/public-export.js';
import {validatePublic} from '../docs/public-schema.js';
import {readEntry} from '../docs/scanner.js';
import {exportText,validate,makeLesson} from '../docs/timetable.js';
import {applyTermCorrections} from '../docs/term-corrections.js';
import example from '../docs/examples/Classframe-demo.json' with {type:'json'};
import academy from '../server/example-school.json' with {type:'json'};

function personal(profile=academy){
  const v=newVersion(profile);
  Object.assign(v,{name:'Draft secret',year:'2026–2027',term:'3',teacherSource:example.version.teacherSource});
  v.teachers=[{versionId:v.id,row:1,name:'Private teacher',subject:'Mathematics'}];
  confirmTeachers(v);
  v.days.forEach((day,i)=>{
    const cells=day.periods.map((p,j)=>({row:1,period:p.id,raw:j?'':'blue',
      category:'Standard',status:'verified',confidence:91,wholeCellText:'Private reading'}));
    setDayScan(v,i,{cells});
    v.days[i].reviewed=true;
    v.photos[i]=example.version.photos[0];
  });
  return v;
}

test('NBIS drafts and old backups keep their original format and public schema',async()=>{
  const v=newVersion();
  assert.equal(v.schema,2);
  assert.equal(Object.hasOwn(v,'profile'),false);
  assert.equal(profileFor(v),NBIS);
  assert.equal(v.days.length,5);
  assert.deepEqual(v.days[0].periods,NBIS.periods);
  v.days[0].periods[0].id='altered';
  assert.equal(NBIS.periods[0].id,'1');
  assert.equal(v.days[1].periods[0].id,'1');
  const legacy=validateVersion(structuredClone(example.version));
  assert.equal((await publicRelease(legacy)).schema,1);
});

test('single-class text downloads and missing-day messages respect the selected class',()=>{
  const rows=[makeLesson({day:'Sat',period:'Lab',subject:'Biology'})];
  assert.equal(JSON.parse(exportText(rows,'json')).lessons[0].class,'9A');
  assert.equal(JSON.parse(exportText(rows,'json','Blue')).lessons[0].class,'Blue');
  assert.match(exportText(rows,'csv','Gold'),/Gold,Saturday,Lab/);
  assert.match(validate(rows,['Tuesday'],'Blue').at(-1).message,/no Blue entries/);
});

test('profiles reject reserved, duplicate and invalid fields while accepting bilingual labels',()=>{
  validateProfile(NBIS);
  validateProfile({...academy,classes:['Бүлэг А','Year 2'],lunch:{'Year 2':'4'}});
  for(const change of [
    {schoolId:'alpha'},{name:'<script>'},{nameMn:null},{timeZone:'Not/Real'},{weekdays:[0,1,1]},
    {weekdays:[1,0]},{weekdays:[]},{weekdays:[7]},{weekdays:['0']},{classes:[]},
    {classes:['Blue','blue','Gold']},{classes:['Blue','Gold','constructor']},
    {classes:['Å','A\u030a'],lunch:{}},
    {periods:[]},{periods:[...academy.periods,academy.periods[0]]},
    {periods:[{id:'1',start:'24:00',end:'25:00'}],lunch:{}},
    {periods:[{id:'1',start:'09:00',end:'08:00'}],lunch:{}},
    {periods:[{...academy.periods[0],teacher:'extra'}],lunch:{}},
    {lunch:{'9A':'1'}},{lunch:{Blue:'missing'}}
  ])assert.throws(()=>validateProfile({...academy,...change}),undefined,JSON.stringify(change));
});

test('personal formats round-trip and export only student fields for the configured school days',async()=>{
  const source=structuredClone(academy),v=personal(source);
  source.classes[0]='Modified';
  assert.equal(v.profile.classes[0],'Blue');
  assert.equal(v.schema,3);
  const restored=validateVersion(JSON.parse(JSON.stringify(v)));
  assert.deepEqual(restored,v);
  const release=await publicRelease(restored);
  assert.equal(release.schema,2);
  assert.deepEqual(release.days.map(d=>d.weekday),[0,1,2,3,5]);
  assert.deepEqual(release.days[4].periods[0].lessons,[{classes:['Blue'],subject:'Mathematics',category:'Standard'}]);
  assert.doesNotMatch(JSON.stringify(release),/Private|Draft secret|data:image|teacher|scan|profile|Academy|Tokyo/);
  validatePublic(release,academy);
  assert.throws(()=>validatePublic(release)); // Never replace the public NBIS feed with a school export.
  assert.throws(()=>validatePublic(release,NBIS));
  assert.throws(()=>validatePublic({...release,profile:academy},academy));
  assert.throws(()=>validatePublic({...release,schema:1},academy));
  for(const change of [
    v=>v.days[4].weekday=4,
    v=>v.days[0].periods[0].id='unknown',
    v=>v.days[0].periods[0].label='Tutor',
    v=>v.days[0].periods[0].lessons[0].classes=['9A'],
    v=>v.days[0].periods[0].review=['9B'],
    v=>v.days[0].periods[0].lessons[0].teacher='Private',
    v=>v.lunch.Blue='invalid'
  ]){
    const copy=structuredClone(release);
    change(copy);
    assert.throws(()=>validatePublic(copy,academy));
  }
  v.days[0].cells[0].status='review';
  v.days[0].cells[0].classes=[];
  const flagged=await publicRelease(v);
  assert.deepEqual(flagged.days[0].periods[0].review,academy.classes);
  assert.deepEqual(flagged.days[0].periods[0].lessons,[]);
  v.id='nbis-2026-11-23';
  assert.equal(applyTermCorrections(v),false);
});

test('invalid grid replacements, class labels and profile mismatches leave saved copies usable',()=>{
  const v=personal({...academy,weekdays:[1,5,6]});
  assert.equal(v.days.length,3);
  const original=structuredClone(v);
  assert.throws(()=>setDayScan(v,3,{cells:[]}),/scheduled day/);
  assert.throws(()=>setDayScan(v,0,{periods:[{id:'6-2'}],cells:[]}),/period IDs/);
  assert.deepEqual(v,original);
  for(const change of [
    copy=>copy.days.pop(),copy=>copy.days[0].cells[0].classes=['9A'],
    copy=>copy.days[0].periods[0].id='6-2',copy=>copy.lunch.Blue='unknown',
    copy=>copy.profile.weekdays=[0],copy=>copy.profile=null
  ]){
    const copy=structuredClone(v);
    change(copy);
    assert.throws(()=>validateVersion(copy));
  }
  assert.equal(validateVersion(v),v);
});

test('custom recognition keeps mixed alphabets, spaced classes and unfamiliar labels reviewable',async()=>{
  const p={...academy,classes:['Year 2','9A','Бүлэг А'],lunch:{}};
  assert.deepEqual(parseRaw(' year 2 ',p).classes,['Year 2']);
  assert.deepEqual(parseRaw('бүлэг а',p).classes,['Бүлэг А']);
  assert.deepEqual(parseRaw('9а105CT',p),{classes:['9A'],room:'105',ct:true});
  assert.deepEqual(parseRaw('9AB105',p).classes,[]);
  assert.deepEqual(parseRaw('9A',academy).classes,[]);
  assert.equal(parseRaw('ASC502',academy).room,'');
  let count=0;
  const result=await readEntry({cell:{},t:0,b:1},async()=>{
    count++;
    return {raw:'9А',confidence:46};
  },academy);
  assert.equal(count,1);
  assert.equal(result.raw,'9А');
  assert.equal(result.wholeCellText,'9А');
});

test('school-local live views map calendar weekdays to the right columns, including Saturday and lunch',async()=>{
  const version=personal();
  version.teachers[0].subject='History';
  version.days[4].cells[0].subjectOverride='Physics';
  const feed=await publicRelease(version);
  const date=new Date('2026-12-19T00:15:00Z');
  assert.deepEqual(schoolClock(date,academy),{day:5,time:'09:15',minute:555});
  assert.equal(dayIndex(academy,4),4);
  assert.equal(dayIndex(academy,6),0);
  const student=publicLive(feed,'Blue',date,academy),local=live(version,'Blue',date);
  assert.equal(student.current.lessons[0].subject,'Physics');
  assert.equal(local.current.lessons[0].subjectOverride,'Physics');
  for(const current of [student,local]){
    assert.equal(current.type,'lesson');
    assert.equal(current.remaining,30);
    assert.equal(current.nextDay,0);
    assert.equal(current.untilNext,2*1440-15);
  }
  const friday=publicLive(feed,'Blue',new Date('2026-12-18T00:15:00Z'),academy);
  assert.equal(friday.type,'weekend');
  assert.equal(friday.nextDay,5);
  assert.equal(friday.untilNext,1440-15);
  assert.equal(publicDay(feed,4,'Blue',academy)[3].type,'lunch');
  feed.lunch={};
  assert.equal(publicDay(feed,4,'Gold',academy)[3].type,'lunch');
  feed.lunch.Blue='3';
  assert.equal(publicDay(feed,4,'Blue',academy)[2].type,'lunch');
});

test('weekly next lesson accounts for short and long daylight saving weekends',()=>{
  const profile={...academy,timeZone:'America/New_York',weekdays:[0]};
  const monday=()=>[{type:'lesson',start:'09:00',end:'09:45'}];
  const spring=liveForDay(monday,new Date('2026-03-06T14:00:00Z'),profile);
  const autumn=liveForDay(monday,new Date('2026-10-30T13:00:00Z'),profile);
  assert.equal(spring.untilNext,71*60);
  assert.equal(autumn.untilNext,73*60);
});

test('out-of-order columns remain chronological and profile lunch conflicts need review',async()=>{
  const v=personal();
  v.days[0].periods.reverse();
  const feed=await publicRelease(v);
  assert.deepEqual(publicDay(feed,0,'Blue',academy).map(p=>p.id),['1','2','3','4']);
  assert.equal(live(v,'Blue',new Date('2026-12-21T00:45:00Z')).type,'break');
  feed.lunch={};
  const changed={...academy,lunch:{Blue:'1'}};
  const [lunch]=publicDay(feed,0,'Blue',changed);
  assert.equal(lunch.type,'lunch');
  assert.equal(lunch.uncertain,true);
  assert.equal(lunch.lessons.length,1);
});

test('custom grids match only complete, unambiguous class lists and preserve original readings',()=>{
  const p={...academy,classes:['Year 2','Blue','9A','9A105CT','Бүлэг А'],lunch:{}};
  assert.deepEqual(parseRaw('year  ２ + Бүлэг А',p).classes,['Year 2','Бүлэг А']);
  assert.deepEqual(parseRaw('Blue/Year 2',p).classes,['Blue','Year 2']);
  assert.deepEqual(parseRaw('Blue, missing',p).classes,[]);
  assert.deepEqual(parseRaw('Blue, BLUE',p).classes,[]);
  assert.deepEqual(parseRaw('9A105CT',p),{classes:['9A105CT'],room:'',ct:false});
  assert.deepEqual(parseRaw('Year   2',{...p,classes:['Year 2','Year  2']}).classes,[]);
  const v=personal(p);
  setDayScan(v,0,{cells:p.periods.map(({id})=>({row:1,period:id,raw:'Blue, Year ２'}))});
  assert.deepEqual(v.days[0].cells[0].classes,['Blue','Year 2']);
  assert.equal(v.days[0].cells[0].original,'Blue, Year ２');
  assert.equal(v.days[0].cells[0].status,'review');
});

test('student exports normalize approved subjects but never silently discard a suspected meeting',async()=>{
  const v=personal();
  v.teachers[0].subject='Computer\u200b   science';
  const c=v.days[1].cells[0];
  Object.assign(c,{category:'Meeting',classes:[],raw:'Possible staff meeting',status:'review'});
  const feed=await publicRelease(v);
  assert.equal(feed.days[0].periods[0].lessons[0].subject,'Computer science');
  assert.deepEqual(feed.days[1].periods[0].review,v.profile.classes);
  assert.doesNotMatch(JSON.stringify(feed),/staff meeting/);
});

test('OCR aliases stay local and do not break ties across similar class labels',()=>{
  const profile={...academy,classes:['7C','Бүлэг А','Year 4','10-A'],lunch:{}};
  assert.deepEqual(parseRaw('7С + БүлэгA',profile).classes,['7C','Бүлэг А']);
  assert.deepEqual(parseRaw('10 – А / year4',profile).classes,['10-A','Year 4']);
  assert.deepEqual(parseRaw('7С',academy).classes,[]);
  const collision={...profile,classes:['7C','7С','Year4','Year 4','9A','9А']};
  assert.deepEqual(parseRaw('7 С',collision).classes,[]);
  assert.deepEqual(parseRaw('7С',collision).classes,['7С']);
  assert.deepEqual(parseRaw('Y ear4',collision).classes,[]);
  assert.deepEqual(parseRaw('9 А',collision).classes,[]);
  assert.deepEqual(parseRaw('7С,7C',profile).classes,[]);
});

test('school files include only the student view and the effective school format',async()=>{
  const v=personal();
  v.teachers[0].room='secret staff room';
  v.days[0].cells[0].room='secret room';
  v.days[0].cells[0].original='private scan';
  delete v.lunch.Blue;
  const text=await schoolFile(v);
  assert.doesNotMatch(text,/private|secret|data:image|teacher|scan|room|account|versionId/i);
  const portable=await readStudentFile(new Blob([text]));
  assert.equal(portable.profile.name,academy.name);
  assert.deepEqual(portable.profile.lunch,{Gold:'4'});
  assert.equal(publicDay(portable.schedule,0,'Blue',portable.profile)[3].type,'end');
  assert.deepEqual(portable.schedule,await publicRelease(v));
  assert.throws(()=>validatePublic(portable.data,academy));
  assert.throws(()=>validatePublic(portable.data));
  const again=await readStudentFile(new Blob([text]));
  assert.equal(again.id,portable.id);
  const changed=JSON.parse(text);
  changed.schedule.days[0].periods[0].lessons[0].subject='History';
  const other=await readStudentFile(new Blob([JSON.stringify(changed)]));
  assert.notEqual(other.id,portable.id,'a repeated name and edition cannot replace another school file');
  assert.equal(portable.schedule.days[0].periods[0].lessons[0].subject,'Mathematics');
  const prior=await publicRelease(example.version);
  assert.deepEqual(JSON.parse(await schoolFile(example.version)),prior);
  assert.equal(studentCopy(prior).profile,NBIS);
});

test('school files reject backups, invalid metadata and incompatible or extra fields',async()=>{
  const data=JSON.parse(await schoolFile(personal()));
  for(const invalid of [null,{},[],example,data.schedule,{...data,format:'classframe-backup'},
    {...data,account:'user'},{...data,profile:{...academy,id:'other'}},
    {...data,profile:{...academy,classes:['Other'],lunch:{}}},
    {...data,profile:{...academy,name:'<img>'}},
    {...data,schedule:{...data.schedule,teacherSource:'photo'}},
    {...data,schedule:await publicRelease(example.version)}]){
    assert.throws(()=>studentCopy(invalid));
  }
  data.schedule.days[0].periods[0].lessons[0].teacher='Hidden';
  await assert.rejects(readStudentFile(new Blob([JSON.stringify(data)])));
  await assert.rejects(readStudentFile(new Blob(['bad json'])));
  await assert.rejects(readStudentFile(new Blob([])));
  await assert.rejects(readStudentFile({size:maxStudentBytes+1,text(){assert.fail('must reject before reading')}}),/1 MiB/);
});
