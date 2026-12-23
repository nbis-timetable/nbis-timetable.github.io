// End-to-end tenant checks use only an in-memory database and fictional data.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {createApp} from '../server/http.mjs';
import {openDatabase,setPassword,createSchool,grant,login,schoolRequest,logout} from '../server/store.mjs';
import {NBIS} from '../docs/profile.js';
import {publicRelease} from '../docs/public-export.js';
import {validatePublic} from '../docs/public-schema.js';
import academy from '../server/example-school.json' with {type:'json'};
import demo from '../docs/examples/Classframe-demo.json' with {type:'json'};

const db=openDatabase(':memory:');
const password='Practice account for a local test';
const adminId=await setPassword(db,'alex',password,true);
const readerId=await setPassword(db,'sam',password,true);
await setPassword(db,'ben',password,true);
createSchool(db,'academy',academy,'alex');
createSchool(db,'other',{...NBIS,name:'Fictional West',nameMn:''},'ben');
grant(db,'other','alex','viewer');
const token=await login(db,{username:'ben',password});
schoolRequest(db,token,'PUT','/api/schools/other/schedule',{
  revision:0,schedule:{...await publicRelease(demo.version),term:'7'}
});
logout(db,token);

const fixture=structuredClone(demo);
const v=fixture.version;
Object.assign(v,{schema:3,profile:academy,lunch:academy.lunch,name:'Local private draft'});
for(const day of v.days){
  day.periods=structuredClone(academy.periods);
  for(const cell of day.cells)cell.classes=cell.classes.map(k=>k==='9A'?'Blue':'Gold');
}
const file=(data,name='timetable.json')=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
const server=createApp(db);
server.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/';
const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
const errors=[];
const writes=[];
async function context(width){
  const ctx=await browser.newContext({viewport:{width,height:844},timezoneId:'America/New_York'});
  ctx.setDefaultTimeout(20000);
  ctx.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
  ctx.on('request',r=>{
    if(r.method()==='PUT'||r.method()==='DELETE')writes.push([r.url(),r.postData()]);
  });
  return ctx;
}
async function fits(page){
  const size=await page.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]);
  assert.ok(size[0]<=size[1],'Page overflow at '+page.url()+' '+size.join(' > '));
}
async function signIn(page,username){
  await page.click('#signIn');
  await page.fill('#username',username);
  await page.fill('#password',password);
  await page.click('#login');
  await page.waitForSelector('#account');
  assert.equal(await page.locator('#account').textContent(),username);
  assert.doesNotMatch(await page.evaluate(()=>document.cookie),/classframe/);
}
async function switchSchool(page,id){
  await page.selectOption('#schoolSelect',id);
  await page.waitForURL(base+'?school='+id);
  await page.waitForSelector('#schoolSettings');
}
async function refresh(page){
  await page.bringToFront();
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
}
async function noPrivateStorage(page){
  const report=await page.evaluate(async()=>{
    const urls=[];
    for(const name of await caches.keys()){
      const cache=await caches.open(name);
      for(const req of await cache.keys())urls.push(req.url,(await cache.match(req)).url);
    }
    return {urls,local:{...localStorage},session:{...sessionStorage},db:await indexedDB.databases()};
  });
  assert.doesNotMatch(JSON.stringify(report.urls),/\/api\/|[?&]school=/);
  assert.doesNotMatch(JSON.stringify([report.local,report.session]),/Academy|Blue|Gold|Tokyo|alex|sam|Fictional West/);
  assert.deepEqual(report.db,[]);
}
async function checkSchoolDraft(){
  const ctx=await context(360),page=await ctx.newPage();
  try{
    await page.goto(base+'?school=academy');
    await signIn(page,'alex');
    await page.click('#newTimetable');
    await fits(page);
    await page.click('#close');
    await noPrivateStorage(page);
    await page.click('#newTimetable');
    await page.fill('#draftName','My Saturday draft');
    await page.click('#copyFormat');
    await page.waitForURL(base+'?library');
    await page.waitForSelector('[data-action="resume"]');
    const drafts=await page.evaluate(async()=> (await import('./storage.js')).list('drafts'));
    assert.equal(drafts.length,1);
    const {version}=drafts[0];
    assert.equal(version.name,'My Saturday draft');
    assert.deepEqual(version.profile,academy);
    assert.deepEqual(version.lunch,academy.lunch);
    assert.deepEqual(version.teachers,[]);
    assert.deepEqual(version.photos,{});
    assert.equal(version.days.length,academy.weekdays.length);
    for(const day of version.days){
      assert.deepEqual(day.cells,[]);
      assert.deepEqual(day.periods,academy.periods);
    }
    assert.doesNotMatch(JSON.stringify(drafts),/accountId|schoolId|session|publisher|alex|admin/);
    assert.ok(!JSON.stringify(drafts).includes(adminId));
    await page.click('[data-action="resume"]');
    await page.locator('.editorhead').getByText(/Example Academy/).waitFor();
    await fits(page);
  }finally{await ctx.close()}
  console.log('Only explicit consent saved a blank, correctly formatted personal draft.');
}

async function checkConflicts(){
  const ctx=await context(390),page=await ctx.newPage();
  try{
    await page.goto(base+'?school=academy');
    await signIn(page,'alex');
    await page.click('#schoolMembers');
    await page.waitForSelector('#role1');
    await page.selectOption('#role1','admin');
    // An operator edits the same membership while the admin is reviewing it.
    grant(db,'academy','sam','publisher');
    await page.click('#saveRole1');
    await page.locator('#toast').filter({hasText:/member list changed/}).waitFor();
    assert.equal(await page.locator('#dialog[open]').count(),0);
    await page.click('#schoolMembers');
    await page.waitForSelector('#role1');
    assert.equal(await page.inputValue('#role1'),'publisher');
    await page.click('#close');
    grant(db,'academy','sam','viewer');

    // A shared browser cookie can rotate without a BroadcastChannel message.
    // Both accounts are authorized at this school, with different roles.
    await page.click('#schoolSettings');
    await page.fill('#schoolName','Must never be saved');
    const switched=await ctx.request.post(base+'api/session',{
      headers:{origin:new URL(base).origin},data:{username:'sam',password}
    });
    assert.equal(switched.status(),200);
    await page.click('#saveSchool');
    await page.locator('#toast').filter({hasText:/account changed/}).waitFor();
    assert.equal(await page.locator('#account').textContent(),'sam');
    assert.equal(await page.locator('#dialog[open],#publishSchool,#schoolMembers').count(),0);
    assert.equal(await page.locator('#main .schoolname').textContent(),'Revised Academy');
    await noPrivateStorage(page);
  }finally{await ctx.close()}
  console.log('Stale membership edits and account changes during an edit were rejected.');
}

async function checkEditor(){
  const ctx=await context(390),page=await ctx.newPage();
  await page.goto(base+'?library');
  await page.click('#customDraft');
  await page.waitForSelector('#schoolName');
  await page.fill('[name="name"]','Saturday timetable');
  await page.fill('#schoolName',academy.name);
  await page.fill('#schoolNameMn',academy.nameMn);
  await page.fill('#schoolZone',academy.timeZone);
  await page.fill('#schoolClasses',academy.classes.join(', '));
  await page.uncheck('#weekday4');
  await page.check('#weekday5');
  await page.fill('#schoolPeriods',academy.periods.map(p=>[p.id,p.start,p.end].join(' | ')).join('\n'));
  await page.fill('#schoolLunch','Blue | 4\nGold | 4');
  await fits(page);
  await page.click('button[type=submit]');
  await page.click('[data-action=resume]');
  await page.locator('.editorhead').getByText(/Example Academy/).waitFor();
  const format=await page.evaluate(async()=>{
    const {list}=await import('./storage.js');
    const [draft]=await list('drafts');
    return draft.version.profile;
  });
  assert.deepEqual(format,academy);
  await page.click('#draftFormat');
  await page.fill('#schoolName','Personal example');
  await page.click('#draftFormatForm [type=submit]');
  await page.locator('.editorhead').getByText(/Personal example/).waitFor();
  await page.click('#leave');
  await page.waitForSelector('#import');
  await page.setInputFiles('#backupFile',file(fixture,'private.json'));
  await page.click('[data-action=open]');
  await page.getByRole('heading',{name:'Class Blue timetable'}).waitFor();
  await page.getByRole('button',{name:'Saturday'}).click();
  await page.locator('#grid').getByText('Saturday').waitFor();
  await page.selectOption('#classSelect','Gold');
  await page.getByRole('heading',{name:'Class Gold timetable'}).waitFor();
  await fits(page);
  await page.click('#libraryNav');
  await page.click('[data-action=edit]');
  await page.getByRole('heading',{name:'Saturday'}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'Friday'}).count(),0);
  await page.click('#draftFormat');
  assert.ok(await page.isDisabled('#schoolClasses'));
  await page.click('#close');
  await page.click('[data-tab=review]');
  await page.click('[data-rday="4"]');
  await page.selectOption('#filter','all');
  await page.locator('[data-cellid]').first().click();
  await page.fill('#craw','gold');
  await page.press('#craw','Tab');
  assert.equal(await page.inputValue('#cclasses'),'Gold');
  await page.click('#close');
  await page.click('#leave');
  // The library only holds summaries. Reopen the previously scanned edit.
  await page.click('[data-action=edit]');
  await page.getByRole('heading',{name:'Saturday'}).waitFor();
  await page.click('#leave');
  const download=page.waitForEvent('download');
  await page.click('[data-action=release]');
  const schedule=validatePublic(JSON.parse(await readFile(await (await download).path(),'utf8')),academy);
  assert.doesNotMatch(JSON.stringify(schedule),/Tutor|teacher|Private|Local|image|profile/);
  assert.equal(schedule.days.at(-1).weekday,5);
  await page.click('[data-action=share]');
  const shared=page.waitForEvent('download');
  await page.click('#downloadSchool');
  const portable=JSON.parse(await readFile(await (await shared).path(),'utf8'));
  assert.deepEqual(portable.profile,academy);
  assert.deepEqual(portable.schedule,schedule);
  assert.doesNotMatch(JSON.stringify(portable),/Tutor|teacher|Private|Local|image|room|scan/i);
  await page.click('#localSchools');
  await page.setInputFiles('#schoolFile',file(portable));
  await page.click('#saveFile');
  await page.getByRole('heading',{name:'Class Blue timetable'}).waitFor();
  assert.equal(await page.locator('#schoolSelect,#signIn,#publishSchool,#schoolMembers').count(),0);
  await fits(page);
  assert.equal(writes.length,0);
  await page.click('#libraryNav');
  await page.click('[data-action=more]');
  page.once('dialog',dialog=>dialog.accept());
  await page.click('#deleteVersion');
  await page.getByText('No saved timetables.').waitFor();
  assert.equal(await page.locator('[data-action=resume]').count(),1);
  await page.click('[data-action=resume]');
  await page.getByRole('heading',{name:'Saturday timetable'}).waitFor();
  await ctx.close();
  console.log('The personal editor created, restored and exported a Saturday format locally.');
  return schedule;
}

try{
  const schedule=await checkEditor();
  await checkSchoolDraft();
  const owner=await context(1280),admin=await owner.newPage();
  await admin.goto(base);
  await admin.getByRole('heading',{name:'Class 9A timetable'}).waitFor();
  await admin.getByText('Timetable ready offline',{exact:true}).waitFor();
  await signIn(admin,'alex');
  await admin.click('#account');
  assert.equal(await admin.inputValue('#accountId'),adminId);
  await admin.click('#close');
  await switchSchool(admin,'academy');
  await admin.getByText('No student timetable has been published yet.').waitFor();
  await admin.click('#publishSchool');
  await admin.setInputFiles('#studentFile',file(fixture,'private.json'));
  await admin.getByText(/Choose a student export matching/).waitFor();
  assert.equal(await admin.locator('#confirmPublish').count(),0);
  assert.equal(writes.length,0);
  await admin.setInputFiles('#studentFile',file(schedule));
  await admin.waitForSelector('#publishCheck');
  assert.match(await admin.locator('#studentPreview').textContent(),/Blue → 4/);
  assert.ok(await admin.isDisabled('#confirmPublish'));
  await admin.check('#publishCheck');
  await admin.click('#confirmPublish');
  await admin.getByRole('heading',{name:'Class Blue timetable'}).waitFor();
  assert.equal(writes.length,1);
  assert.deepEqual(JSON.parse(writes[0][1]),{revision:0,schedule});
  await admin.locator('#grid').getByText('Saturday').waitFor();
  await admin.selectOption('#classSelect','Gold');
  await admin.click('#schoolSettings');
  await admin.fill('#schoolName','Revised Academy');
  await admin.click('#saveSchool');
  await admin.locator('#main .schoolname').getByText('Revised Academy').waitFor();
  await admin.click('#schoolMembers');
  await admin.fill('#memberId','00000000-0000-0000-0000-000000000000');
  await admin.click('#grantMember');
  await admin.getByText(/whether the account is active/).waitFor();
  await admin.fill('#memberId',readerId);
  await admin.click('#grantMember');
  await admin.getByRole('heading',{name:'sam'}).waitFor();
  await admin.click('#close');
  await switchSchool(admin,'other');
  await admin.getByRole('heading',{name:'Class 6A timetable'}).waitFor();
  await admin.selectOption('#classSelect','9A');
  await admin.getByRole('heading',{name:'Class 9A timetable'}).waitFor();
  assert.match(await admin.locator('.meta').textContent(),/Term 7/);
  assert.equal(await admin.locator('#publishSchool,#schoolMembers').count(),0);
  await admin.click('#schoolSettings');
  assert.equal(await admin.locator('#saveSchool').count(),0);
  assert.ok(await admin.locator('#schoolName').isDisabled());
  await admin.click('#close');
  await switchSchool(admin,'academy');
  await admin.getByRole('heading',{name:'Class Blue timetable'}).waitFor();
  await noPrivateStorage(admin);
  const schoolGets=[];
  admin.on('request',r=>{
    if(r.method()==='GET' && r.url().includes('/api/'))schoolGets.push(r.url());
  });
  const status=admin.waitForResponse(r=>r.url()===base+'api/session');
  await refresh(admin);
  await (await status).finished();
  await admin.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
  assert.ok(schoolGets.length>0);
  assert.ok(schoolGets.every(url=>url===base+'api/session'));
  console.log('Reviewed publishing, profile changes, membership and switching school roles passed.');

  const member=await context(390),reader=await member.newPage();
  await reader.goto(base+'?school=other&library');
  await reader.getByText('Sign in to see this school.').waitFor();
  await signIn(reader,'sam');
  await reader.getByText(/unavailable to your account/).waitFor();
  assert.doesNotMatch(await reader.locator('body').textContent(),/Fictional West|Term 7/);
  assert.equal(await reader.locator('#schoolSelect option[value="other"]').count(),0);
  await switchSchool(reader,'academy');
  await reader.getByRole('heading',{name:'Class Blue timetable'}).waitFor();
  assert.equal(await reader.locator('#publishSchool,#schoolMembers').count(),0);
  await reader.getByRole('button',{name:'Saturday'}).click();
  await reader.locator('#grid').getByText('Saturday').waitFor();
  await reader.click('#settings');
  await reader.selectOption('#pref-lang','mn');
  await reader.click('#apply');
  await reader.locator('#grid').getByText('Бямба').waitFor();
  await reader.locator('#main .schoolname').getByText('Жишээ сургууль').waitFor();
  await fits(reader);
  await reader.click('#settings');
  await reader.selectOption('#pref-lang','en');
  await reader.click('#apply');
  await reader.evaluate(async()=>{await navigator.serviceWorker.ready});
  await reader.click('#schoolSettings');
  await member.setOffline(true);
  await reader.getByText('Reconnect to check school access.').waitFor();
  assert.doesNotMatch(await reader.locator('body').textContent(),/Revised Academy|Blue|Gold|Tokyo|sam/);
  assert.equal(await reader.locator('#dialog[open],#grid,#schoolName').count(),0);
  await reader.reload();
  await reader.getByText('Reconnect to check school access.').waitFor();
  assert.equal(await reader.locator('#grid').count(),0);
  await member.setOffline(false);
  await reader.getByRole('heading',{name:'Class Blue timetable'}).waitFor();
  await noPrivateStorage(reader);
  console.log('Unauthorized links, mobile localization, offline clearing and reconnection passed.');

  await checkConflicts();
  await admin.click('#schoolMembers');
  await admin.selectOption('#role1','publisher');
  await admin.click('#saveRole1');
  await admin.locator('.memberList .version').last().getByText('Publisher',{exact:true}).first().waitFor();
  await refresh(reader);
  await reader.waitForSelector('#publishSchool');
  await reader.click('#publishSchool');
  assert.match(await reader.locator('#modalTitle').textContent(),/Revised Academy · academy/);
  const partial=structuredClone(schedule);
  for(const day of partial.days)for(const p of day.periods)p.lessons=[];
  await reader.setInputFiles('#studentFile',file(partial));
  await reader.locator('#studentPreview').getByText(/Classes with no lessons · Blue, Gold/).waitFor();
  assert.match(await reader.locator('#studentPreview').textContent(),/Currently published/);
  await reader.check('#publishCheck');
  await reader.setInputFiles('#studentFile',file(schedule,'replacement.json'));
  await reader.getByText(/Classes with no lessons/).waitFor({state:'detached'});
  assert.ok(await reader.isDisabled('#confirmPublish'));
  await fits(reader);
  await reader.waitForSelector('#confirmPublish');
  admin.once('dialog',d=>d.accept());
  await admin.click('#removeMember1');
  await admin.getByRole('heading',{name:'sam'}).waitFor({state:'detached'});
  await reader.check('#publishCheck');
  await reader.click('#confirmPublish');
  await reader.getByText(/unavailable to your account/).first().waitFor();
  assert.equal(await reader.locator('#dialog[open],#grid,#studentPreview').count(),0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM schedules WHERE school_id='academy'").get().n,1);
  await admin.click('#close');
  const otherTab=await owner.newPage();
  await otherTab.goto(base+'?school=academy');
  await otherTab.waitForSelector('#grid');
  await otherTab.click('#schoolMembers');
  await otherTab.waitForSelector('#addMember');
  await admin.click('#signOut');
  for(const page of [admin,otherTab]){
    await page.getByText('Sign in to see this school.').waitFor();
    assert.equal(await page.locator('#dialog[open],#grid,#addMember').count(),0);
    assert.doesNotMatch(await page.locator('body').textContent(),/Revised Academy|Blue|Gold|alex/);
  }
  await signIn(admin,'alex');
  await admin.waitForSelector('#grid');
  // Change the same profile from a second authorized session while the form is open.
  await admin.click('#schoolSettings');
  await admin.fill('#schoolName','Stale name');
  const concurrent=await login(db,{username:'alex',password});
  const actual=schoolRequest(db,concurrent,'GET','/api/schools/academy');
  schoolRequest(db,concurrent,'PUT','/api/schools/academy/profile',{
    revision:actual.revision,profile:{...actual.profile,name:'Latest Academy'},archive:false
  });
  logout(db,concurrent);
  await admin.click('#saveSchool');
  await admin.locator('#main .schoolname').getByText('Latest Academy').waitFor();
  await admin.locator('#toast').filter({hasText:/Review the latest version/}).waitFor();
  assert.equal(await admin.locator('#dialog[open]').count(),0);
  await admin.click('#schoolSettings');
  await admin.uncheck('#weekday5');
  await admin.click('#saveSchool');
  await admin.getByText(/current timetable does not fit/).waitFor();
  assert.equal(db.prepare("SELECT active_revision FROM schools WHERE id='academy'").get().active_revision,1);
  await admin.check('#archive');
  await admin.click('#saveSchool');
  await admin.getByText('No student timetable has been published yet.').waitFor();
  assert.equal(db.prepare("SELECT count(*) AS n FROM schedules WHERE school_id='academy'").get().n,1);
  assert.equal(db.prepare("SELECT active_revision FROM schools WHERE id='other'").get().active_revision,1);
  db.prepare('UPDATE sessions SET expires_at=0 WHERE user_id=?').run(adminId);
  await refresh(admin);
  await admin.getByText('Sign in to see this school.').waitFor();
  assert.equal(await admin.locator('#grid').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Revocation during review, cross-tab sign-out, stale edits, archiving and expiration passed.');
}finally{
  await browser.close();
  server.close();
  db.close();
}
