import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {spawnSync} from 'node:child_process';
import {request as send} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server/http.mjs';
import {openDatabase,setPassword,createSchool,grant,privatePath,setActive,login,schoolRequest} from '../server/store.mjs';
import {NBIS} from '../docs/profile.js';
import {publicRelease} from '../docs/public-export.js';
import studentFile from '../docs/examples/Example-Academy.json' with {type:'json'};
import example from '../docs/examples/Classframe-demo.json' with {type:'json'};

const password='Fictional local test passphrase';
const feed=await publicRelease(example.version);
const alpha='/api/schools/alpha',beta='/api/schools/beta';

test('operator provisioning and private backups preserve school data without restoring sessions',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'classframe-admin-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'nested','school.sqlite'),backup=join(dir,'copy.sqlite');
  const run=(args,input='',status=0)=>{
    const result=spawnSync(process.execPath,['server/admin.mjs',...args],{
      env:{...process.env,CLASSFRAME_DB:file},input,encoding:'utf8'
    });
    assert.equal(result.status,status,result.stderr);
    assert.ok(!result.stdout.includes(password));
    return result.stdout;
  };
  run(['init']);
  run(['add-user','owner'],password+'\n');
  run(['create-school','academy','owner','server/example-school.json']);
  run(['init']);
  const db=openDatabase(file);
  t.after(()=>db.close());
  const token=await login(db,{username:'owner',password});
  run(['backup',backup]);
  run(['backup',backup],'',1);
  if(process.platform!=='win32')assert.equal((await stat(backup)).mode&0o077,0);
  const copy=openDatabase(backup);
  try{
    assert.equal(schoolRequest(copy,token,'GET','/api/session').user,null);
    const restored=await login(copy,{username:'owner',password});
    assert.equal(schoolRequest(copy,restored,'GET','/api/schools/academy').role,'admin');
  }finally{copy.close()}
  assert.equal(schoolRequest(db,token,'GET','/api/session').user.username,'owner');
  run(['revoke-sessions']);
  assert.equal(schoolRequest(db,token,'GET','/api/session').user,null);
  db.exec('PRAGMA user_version=2');
  assert.throws(()=>openDatabase(file),/newer/);
});

test('HTTPS deployment pins the host and uses a host-only secure cookie behind the proxy',async t=>{
  const db=openDatabase(':memory:');
  const origin='https://classes.example.org';
  const server=createApp(db,{origin});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();db.close()});
  await setPassword(db,'tester',password,true);
  const signIn=host=>new Promise((resolve,reject)=>{
    const req=send({hostname:'127.0.0.1',port:server.address().port,path:'/api/session',method:'POST',
      headers:{host,origin,'content-type':'application/json'}},res=>{res.resume();resolve(res)});
    req.on('error',reject);
    req.end(JSON.stringify({username:'tester',password}));
  });
  assert.equal((await signIn('unrelated.example')).statusCode,403);
  const response=await signIn('classes.example.org');
  assert.equal(response.statusCode,200);
  const [cookie]=response.headers['set-cookie'];
  assert.match(cookie,/^__Host-classframe=.*; Path=\/; HttpOnly; SameSite=Strict; Max-Age=28800; Secure$/);
  assert.doesNotMatch(cookie,/domain=/i);
  assert.equal(response.headers['referrer-policy'],'no-referrer');
  assert.equal(response.headers['access-control-allow-origin'],undefined);
});

test('initialization preserves data, scopes schedule revisions and keeps the database private',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'classframe-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'school.sqlite');
  const other=join(dir,'other.sqlite');
  const unrelated=new DatabaseSync(other);
  try{
    unrelated.exec('CREATE TABLE unrelated(value TEXT)');
    assert.throws(()=>openDatabase(other),/empty file/);
    assert.equal(unrelated.prepare('SELECT COUNT(*) AS n FROM sqlite_schema').get().n,1);
    assert.equal(unrelated.prepare('PRAGMA user_version').get().user_version,0);
  }finally{unrelated.close()}
  let db=openDatabase(file);
  await setPassword(db,'admin',password,true);
  createSchool(db,'alpha',{...NBIS,name:'Alpha'},'admin');
  assert.throws(()=>createSchool(db,'nbis',NBIS,'admin'),/reserved/);
  assert.throws(()=>createSchool(db,'failed',NBIS,'nobody'),/active account/);
  assert.throws(()=>privatePath('docs/backup.sqlite'),/outside docs/);
  // Simulate the prior version 1 database, before the session indexes.
  db.exec('DROP INDEX sessions_user; DROP INDEX sessions_expire;');
  db.close();
  db=openDatabase(file);
  try{
    assert.deepEqual(db.prepare('SELECT id FROM schools').all().map(r=>r.id),['alpha']);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,1);
    const indexes=db.prepare('PRAGMA index_list(sessions)').all().map(r=>r.name);
    assert.ok(indexes.includes('sessions_user') && indexes.includes('sessions_expire'));
    assert.throws(()=>db.exec("UPDATE schools SET active_revision=1 WHERE id='alpha'"),/FOREIGN KEY/);
  }finally{db.close();}
});

test('private school HTTP API',async t=>{
  const db=openDatabase(':memory:');
  const server=createApp(db);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();db.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const accounts={};
  for(const name of ['ann','ben','pam','vic','newuser'])accounts[name]=await setPassword(db,name,password,true);
  createSchool(db,'alpha',{...NBIS,name:'School Alpha',nameMn:''},'ann');
  createSchool(db,'beta',{...NBIS,name:'School Beta',nameMn:''},'ben');
  grant(db,'alpha','pam','publisher');
  grant(db,'beta','pam','viewer');
  grant(db,'alpha','vic','viewer');

  async function request(cookie,path,method='GET',body,status=200,extra={}){
    const headers={origin,'content-type':'application/json',cookie,...extra};
    const response=await fetch(origin+path,{method,headers,body:JSON.stringify(body)});
    assert.match(response.headers.get('cache-control'),/no-store/);
    const data=await response.json();
    assert.equal(response.status,status,method+' '+path+' '+(data.error??''));
    return {data,cookie:response.headers.get('set-cookie'),etag:response.headers.get('etag')};
  }
  async function signIn(username,previous=''){
    const {data,cookie}=await request(previous,'/api/session','POST',{username,password});
    assert.equal(data.user.id,accounts[username]);
    assert.match(cookie,/HttpOnly; SameSite=Strict/);
    assert.doesNotMatch(JSON.stringify(data),/hash|password|token|salt/i);
    return cookie.split(';')[0];
  }
  const ann=await signIn('ann'),ben=await signIn('ben'),pam=await signIn('pam'),vic=await signIn('vic');

  await t.test('public NBIS works without a cookie, private assets and invalid origins are blocked',async()=>{
    assert.equal((await fetch(origin+'/timetable.json')).status,200);
    assert.match(await (await fetch(origin+'/')).text(),/classframe-api/);
    for(const path of ['/server/store.mjs','/var/classframe.sqlite','/server/example-school.json','/schools/alpha.json'])
      assert.equal((await fetch(origin+path)).status,404);
    assert.deepEqual((await request('','/api/session')).data,{user:null,schools:[]});
    await request('',alpha,'GET',undefined,401);
    await request('classframe_local=made-up',alpha,'GET',undefined,401);
    await request('','/api/session','POST',{username:'ann',password:'wrong'},401);
    await request('','/api/session','POST',{username:'ann',password},403,{origin:'https://elsewhere.example'});
    await request(ann,alpha+'/schedule','PUT',{revision:0,schedule:feed},403,{origin:'null'});
    await request(ann,alpha+'/schedule','PUT',{},415,{'content-type':'text/plain'});
    await request(ann,alpha+'/schedule','PUT',{data:'x'.repeat(1024*1024)},413);
    await request(ann,alpha+'/profile','PUT',{data:'x'.repeat(65536)},413);
    const link=await fetch(origin+'/?school=alpha');
    assert.match(link.headers.get('cache-control'),/no-store/);
    assert.doesNotMatch(await link.text(),/School Alpha|School Beta/);
    assert.throws(()=>createApp(db,{origin:'http://school.example'}),/HTTPS/);
  });

  await t.test('school lists reflect each account and direct requests cannot change membership context',async()=>{
    const list=async cookie=>(await request(cookie,'/api/schools')).data.schools.map(s=>[s.id,s.role]);
    assert.deepEqual(await list(ann),[['alpha','admin']]);
    assert.deepEqual(await list(pam),[['alpha','publisher'],['beta','viewer']]);
    for(const path of [beta,beta+'/schedule',beta+'/profile',beta+'/members',alpha+'/schedule/'+accounts.ben]){
      const hidden=await request(ann,path,'GET',undefined,404,{'X-User-Id':accounts.ben,'X-School-Id':'beta'});
      assert.deepEqual(hidden.data,{error:'not_found'});
    }
    await request(ann,beta+'/schedule','PUT',{revision:0,schedule:feed},404);
    await request(ann,beta+'/profile','PUT',{revision:0,profile:NBIS,archive:true},404);
    await request(ann,beta+'/members/'+accounts.ann,'PUT',{role:'admin'},404);
    await request(ann,beta+'/members/'+accounts.ben,'DELETE',undefined,404);
    await request(ann,alpha+'/schedule?school=beta','GET',undefined,400);
    await request(ann,alpha+'%2Fschedule','GET',undefined,404);
    await request(ann,alpha+'/schedule','PUT',{revision:0,schoolId:'beta',schedule:feed},400);
    await request(vic,alpha+'/members/'+accounts.vic,'PUT',{role:'admin'},403);
    await request(pam,alpha+'/members','GET',undefined,403);
    await request(pam,alpha+'/profile','PUT',{revision:0,profile:NBIS,archive:false},403);
    await request(pam,beta+'/schedule','PUT',{revision:0,schedule:feed},403);
    await request(vic,alpha+'/schedule','PUT',{revision:0,schedule:feed},403);
    assert.equal((await request(ben,beta)).data.revision,0);
  });

  await t.test('a portable file opens as a public asset and cannot grant membership or publish a profile',async()=>{
    assert.deepEqual(await (await fetch(origin+'/examples/Example-Academy.json')).json(),studentFile);
    await request('',alpha+'/schedule','PUT',{revision:0,schedule:studentFile},401);
    await request(ann,beta+'/schedule','PUT',{revision:0,schedule:studentFile},404);
    await request(vic,alpha+'/schedule','PUT',{revision:0,schedule:studentFile},403);
    await request(pam,alpha+'/schedule','PUT',{revision:0,schedule:studentFile},400);
    assert.equal((await request(ann,alpha)).data.revision,0);
  });

  await t.test('publications reject private fields, mismatched profiles and stale edits',async()=>{
    for(const mutate of [
      s=>s.roster=[],s=>s.schoolId='beta',s=>s.days[0].periods[0].lessons[0].room='PRIVATE',
      s=>s.days[0].periods[0].review=['Unknown'],s=>s.days[0].periods[0].id='49',
      s=>s.days[0].periods[0].lessons[0].classes=['99X'],s=>s.days.pop()
    ]){
      const copy=structuredClone(feed);mutate(copy);
      await request(pam,alpha+'/schedule','PUT',{revision:0,schedule:copy},400);
    }
    await request(ann,alpha+'/schedule','PUT',{revision:0,schedule:example},400);
    const first=await request(pam,alpha+'/schedule','PUT',{revision:0,schedule:feed});
    assert.equal(first.data.revision,1);
    assert.deepEqual(first.data.schedule,feed);
    await request(ann,alpha+'/schedule','PUT',{revision:0,schedule:feed},409);
    assert.equal((await request(vic,alpha+'/schedule')).data.schedule.edition,feed.edition);
    assert.equal((await request(pam,beta)).data.schedule,null);
    const second=await request(ben,beta+'/schedule','PUT',{revision:0,schedule:{...feed,term:'7'}});
    assert.equal(second.data.revision,1);
    assert.notEqual(second.data.schedule.edition,feed.edition);
    assert.equal((await request(pam,beta)).data.schedule.term,'7');
    assert.deepEqual((await request(ann,alpha)).data.schedule,feed);
    const profile={...NBIS,name:'North',classes:['Blue'],lunch:{}};
    await request(ann,alpha+'/profile','PUT',{revision:1,profile,archive:false},409);
    await request(ann,alpha+'/profile','PUT',{revision:1,profile:{...profile,admin:true},archive:true},400);
    const changed=await request(ann,alpha+'/profile','PUT',{revision:1,profile,archive:true});
    assert.equal(changed.data.schedule,null);
    assert.equal(changed.data.revision,2);
    assert.equal(db.prepare('SELECT count(*) AS n FROM schedules').get().n,2);
    assert.equal((await request(ben,beta)).data.schedule.term,'7');
  });

  await t.test('two writers using one revision cannot silently replace each other',async()=>{
    const publish=term=>fetch(origin+beta+'/schedule',{
      method:'PUT',headers:{origin,cookie:ben,'content-type':'application/json'},
      body:JSON.stringify({revision:1,schedule:{...feed,term}})
    });
    const responses=await Promise.all([publish('8'),publish('9')]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
    assert.equal((await responses.find(r=>r.status===409).json()).error,'stale_revision');
    const saved=await responses.find(r=>r.status===200).json();
    assert.equal(saved.revision,2);
    assert.deepEqual((await request(pam,beta)).data.schedule,saved.schedule);
    const summary=(await request(pam,'/api/session')).data.schools.find(s=>s.id==='beta');
    assert.equal(summary.revision,2);
    assert.equal(summary.role,'viewer');
    assert.equal((await request(ann,alpha)).data.schedule,null);
  });

  await t.test('an open form cannot operate under another tab’s changed account',async()=>{
    const wrong={'x-classframe-account':accounts.pam};
    const before=(await request(ann,alpha)).data;
    const changed=await request(ann,alpha+'/profile','PUT',{
      profile:NBIS,revision:before.revision,archive:true
    },409,wrong);
    assert.equal(changed.data.error,'account_changed');
    await request(ann,alpha,'GET',undefined,409,wrong);
    await request(pam,alpha+'/members','GET',undefined,403,wrong);
    assert.deepEqual((await request(ann,alpha)).data,before);
  });

  await t.test('stale member lists cannot undo a newer change or cross schools',async()=>{
    const path=alpha+'/members',target=path+'/'+accounts.newuser;
    const {data,etag}=await request(ann,path);
    assert.ok(etag && etag===data.etag);
    const original={'if-match':etag};
    const other=await request(ben,beta+'/members');
    await request(ann,target,'PUT',{role:'viewer'},428);
    await request(ann,target,'PUT',{role:'viewer'},412,{'if-match':other.etag});
    await request(ann,beta+'/members/'+accounts.newuser,'PUT',{role:'viewer'},404,{'if-match':other.etag});
    await request(vic,target,'DELETE',undefined,403,original);
    await request(ann,target,'PUT',{role:'viewer'},200,original);
    await request(ann,target,'PUT',{role:'admin'},412,original);
    await request(ann,target,'DELETE',undefined,412,original);
    const now=await request(ann,path);
    assert.equal(now.data.members.find(u=>u.id===accounts.newuser).role,'viewer');
    assert.equal((await request(ben,beta+'/members')).etag,other.etag);
    grant(db,'alpha','newuser','publisher');
    await request(ann,target,'DELETE',undefined,412,{'if-match':now.etag});
    await request(ann,target,'DELETE',undefined,200,{'if-match':(await request(ann,path)).etag});
  });

  await t.test('school-local roles and revocation take effect on active sessions, protecting the last admin',async()=>{
    async function edit(actor,path,method,body,status=200){
      const {etag}=await request(actor,alpha+'/members');
      return request(actor,path,method,body,status,{'if-match':etag});
    }
    const members=alpha+'/members/';
    const list=(await request(ann,alpha+'/members')).data.members;
    assert.deepEqual(list.map(u=>u.username),['ann','pam','vic']);
    await edit(ann,members+accounts.ann,'DELETE',undefined,409);
    await edit(ann,members+accounts.ann,'PUT',{role:'publisher'},409);
    assert.throws(()=>setActive(db,'user','ann',false),/last_admin/);
    await edit(ann,members+accounts.ben,'DELETE',undefined,404);
    await edit(ann,members+accounts.newuser,'PUT',{role:'owner'},400);
    await edit(ann,members+accounts.newuser,'PUT',{role:'viewer'});
    await edit(ann,members+accounts.vic,'PUT',{role:'admin'});
    await request(vic,alpha+'/members');
    await edit(vic,members+accounts.ann,'DELETE');
    await request(ann,alpha,'GET',undefined,404);
    await edit(vic,members+accounts.pam,'DELETE');
    await request(pam,alpha,'GET',undefined,404);
    await request(pam,beta);
    setActive(db,'school','beta',false);
    await request(ben,beta,'GET',undefined,404);
    assert.deepEqual((await request(pam,'/api/schools')).data.schools,[]);
    setActive(db,'school','beta',true);
    await request(ben,beta);
  });

  await t.test('sign-out, session rotation, expiry, disable and password reset revoke credentials',async()=>{
    const rotated=await signIn('ann',ben);
    await request(ben,beta,'GET',undefined,401);
    const out=await request(rotated,'/api/session','DELETE');
    assert.match(out.cookie,/Max-Age=0/);
    await request(rotated,'/api/schools','GET',undefined,401);
    db.prepare('UPDATE sessions SET expires_at=0 WHERE user_id=?').run(accounts.pam);
    await request(pam,beta,'GET',undefined,401);
    const fresh=await signIn('pam');
    setActive(db,'user','pam',false);
    await request(fresh,beta,'GET',undefined,401);
    await setPassword(db,'vic','Another test-only password');
    await request(vic,alpha,'GET',undefined,401);
  });
  await t.test('sign-in attempts are bounded before hashing',async()=>{
    for(let i=0;i<12;i++)await request('','/api/session','POST',{username:'limit'},400);
    await request('','/api/session','POST',{username:'limit',password},429);
  });
});
