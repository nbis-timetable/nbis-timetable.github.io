import {DatabaseSync} from 'node:sqlite';
import {randomBytes, randomUUID, createHash, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {mkdirSync, realpathSync, lstatSync} from 'node:fs';
import {dirname, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateProfile, exactFields} from '../docs/profile.js';
import {validatePublic} from '../docs/public-schema.js';

export const docs = realpathSync(fileURLToPath(new URL('../docs/',import.meta.url)));
export const defaultDB = process.env.CLASSFRAME_DB || fileURLToPath(new URL('../var/classframe.sqlite',import.meta.url));
const applicationId=0x4346524d; // CFRM, stored in the SQLite file header.

export class RequestError extends Error {
  constructor(status,code){super(code);this.status=status;}
}
const reject=(status,code)=>{throw new RequestError(status,code)};
const invalid=()=>reject(400,'invalid_request');
const missing=()=>reject(404,'not_found');

export function privatePath(path){
  const file=resolve(path);
  const inside=p=>p===docs||p.startsWith(docs+sep);
  if(inside(file))throw Error('Choose a database path outside docs.');
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  if(inside(realpathSync(dirname(file))) || lstatSync(file,{throwIfNoEntry:false})?.isSymbolicLink())
    throw Error('Choose a private database path without symlinks into docs.');
  return file;
}

function transaction(db,write,fn){
  db.exec(write?'BEGIN IMMEDIATE':'BEGIN');
  try{
    const result=fn();
    db.exec('COMMIT');
    return result;
  }catch(error){
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openDatabase(path=defaultDB){
  const db=new DatabaseSync(path===':memory:'?path:privatePath(path));
  try{
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;');
    transaction(db,true,()=>{
      const {user_version:version}=db.prepare('PRAGMA user_version').get();
      const {application_id:id}=db.prepare('PRAGMA application_id').get();
      if(version>1)throw Error('This database requires a newer Classframe server.');
      if(version===1 && id!==applicationId || version===0 && (id!==0 || db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()))
        throw Error('Choose an empty file or a Classframe database.');
      if(version===0)db.exec(`
        CREATE TABLE users (
          id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, salt BLOB NOT NULL,
          password_hash BLOB NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
        ) STRICT;
        CREATE TABLE schools (
          id TEXT PRIMARY KEY CHECK(id <> 'nbis'), profile TEXT NOT NULL,
          active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
          revision INTEGER NOT NULL DEFAULT 0, active_revision INTEGER,
          FOREIGN KEY(id,active_revision) REFERENCES schedules(school_id,revision)
        ) STRICT;
        CREATE TABLE memberships (
          school_id TEXT NOT NULL REFERENCES schools(id), user_id TEXT NOT NULL REFERENCES users(id),
          role TEXT NOT NULL CHECK(role IN ('viewer','publisher','admin')),
          PRIMARY KEY(school_id,user_id)
        ) STRICT;
        CREATE INDEX user_schools ON memberships(user_id);
        CREATE TABLE sessions (
          token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX user_sessions ON sessions(user_id);
        CREATE TABLE schedules (
          school_id TEXT NOT NULL REFERENCES schools(id), revision INTEGER NOT NULL,
          published_by TEXT NOT NULL REFERENCES users(id), published_at INTEGER NOT NULL,
          profile TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(school_id,revision)
        ) STRICT;
        PRAGMA application_id=${applicationId};
        PRAGMA user_version=1;
      `);
      // These are additive on existing version 1 databases. Expiry cleanup
      // and account-wide revocation should not scan every other session.
      db.exec(`CREATE INDEX IF NOT EXISTS sessions_expire ON sessions(expires_at);
        CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);`);
    });
    return db;
  }catch(error){db.close();throw error;}
}

const derive=promisify(scrypt);
const passwordHash=(password,salt)=>derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
const digest=value=>createHash('sha256').update(value).digest('hex');
const usernamePattern=/^[a-z0-9][a-z0-9._-]{1,63}$/;
export const schoolIdPattern=/^[a-z0-9][a-z0-9-]{0,47}$/;
export const sessionLifetime=8*60*60*1000;

// Operator-only functions. No account creation or password reset HTTP route.
export async function setPassword(db,username,password,create=false){
  if(typeof username!=='string'||!usernamePattern.test(username))throw Error('Use a lowercase username of 2 to 64 characters.');
  if(typeof password!=='string'||password.length<12||password.length>256)throw Error('Use a password of 12 to 256 characters.');
  const salt=randomBytes(16), hash=await passwordHash(password,salt);
  return transaction(db,true,()=>{
    const current=db.prepare('SELECT id FROM users WHERE username=?').get(username);
    if(create){
      if(current)throw Error('Account already exists.');
      const id=randomUUID();
      db.prepare('INSERT INTO users (id,username,salt,password_hash) VALUES (?,?,?,?)').run(id,username,salt,hash);
      return id;
    }
    if(!current)throw Error('Unknown account.');
    db.prepare('UPDATE users SET salt=?,password_hash=? WHERE id=?').run(salt,hash,current.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(current.id);
    return current.id;
  });
}

function accountId(db,username){
  const account=db.prepare('SELECT id FROM users WHERE username=? AND active=1').get(username);
  if(!account)throw Error('An active account is required.');
  return account.id;
}
export function createSchool(db,id,profile,username){
  if(typeof id!=='string'||!schoolIdPattern.test(id)||id==='nbis')throw Error('Invalid or reserved school ID.');
  validateProfile(profile);
  transaction(db,true,()=>{
    const user=accountId(db,username);
    db.prepare('INSERT INTO schools(id,profile) VALUES (?,?)').run(id,JSON.stringify(profile));
    changeMembership(db,id,user,'admin');
  });
}

function protectLastAdmin(db,schoolId,userId){
  const other=db.prepare(`SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.school_id=? AND m.role='admin' AND m.user_id<>? AND u.active=1`).get(schoolId,userId);
  if(!other)reject(409,'last_admin');
}
function changeMembership(db,schoolId,userId,role){
  const member=db.prepare('SELECT role FROM memberships WHERE school_id=? AND user_id=?').get(schoolId,userId);
  if(member?.role==='admin' && role!=='admin')protectLastAdmin(db,schoolId,userId);
  if(role===null){
    if(!member)missing();
    db.prepare('DELETE FROM memberships WHERE school_id=? AND user_id=?').run(schoolId,userId);
    return;
  }
  if(!['viewer','publisher','admin'].includes(role))invalid();
  if(!db.prepare('SELECT 1 FROM users WHERE id=? AND active=1').get(userId))missing();
  db.prepare(`INSERT INTO memberships(school_id,user_id,role) VALUES (?,?,?)
    ON CONFLICT(school_id,user_id) DO UPDATE SET role=excluded.role`).run(schoolId,userId,role);
}
export function grant(db,schoolId,username,role){
  transaction(db,true,()=>{
    if(!db.prepare('SELECT 1 FROM schools WHERE id=?').get(schoolId))missing();
    changeMembership(db,schoolId,accountId(db,username),role);
  });
}
export function setActive(db,type,key,active){
  transaction(db,true,()=>{
    if(type==='school'){
      if(!db.prepare('UPDATE schools SET active=? WHERE id=?').run(Number(active),key).changes)missing();
      return;
    }
    if(type!=='user')invalid();
    const account=db.prepare('SELECT id FROM users WHERE username=?').get(key);
    if(!account)missing();
    if(!active){
      const admins=db.prepare("SELECT school_id FROM memberships WHERE user_id=? AND role='admin'").all(account.id);
      for(const {school_id} of admins)protectLastAdmin(db,school_id,account.id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(account.id);
    }
    db.prepare('UPDATE users SET active=? WHERE id=?').run(Number(active),account.id);
  });
}

export function logout(db,token){
  if(token)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(token));
}

export async function login(db,body,previousToken){
  if(!exactFields(body,['username','password']) || typeof body.username!=='string' ||
     typeof body.password!=='string'||body.password.length>256)invalid();
  const username=body.username.trim().toLowerCase();
  const account=db.prepare('SELECT id,salt,password_hash FROM users WHERE username=? AND active=1').get(username);
  // Unknown accounts take the same expensive password check.
  const hash=await passwordHash(body.password,account?.salt??Buffer.alloc(16));
  if(!account||!timingSafeEqual(hash,account.password_hash))reject(401,'invalid_credentials');
  return transaction(db,true,()=>{
    // The operator may have disabled this account or reset its password while
    // the asynchronous password check was running.
    if(!db.prepare('SELECT 1 FROM users WHERE id=? AND password_hash=? AND active=1').get(account.id,hash))
      reject(401,'invalid_credentials');
    const token=randomBytes(32).toString('base64url');
    logout(db,previousToken);
    db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token),account.id,Date.now()+sessionLifetime);
    return token;
  });
}

function session(db,token){
  if(!token)return;
  return db.prepare(`SELECT u.id,u.username,s.expires_at AS expiresAt FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1`).get(digest(token),Date.now());
}

function schoolsFor(db,userId){
  return db.prepare(`SELECT s.id,json_extract(s.profile,'$.name') AS name,
    json_extract(s.profile,'$.nameMn') AS nameMn,m.role,s.revision FROM schools s
    JOIN memberships m ON m.school_id=s.id WHERE m.user_id=? AND s.active=1 ORDER BY s.id`).all(userId);
}
function currentSchool(db,schoolId,userId,includeSchedule=true){
  const row=db.prepare(`SELECT s.id,s.profile,s.revision,m.role,t.data FROM schools s
    JOIN memberships m ON m.school_id=s.id AND m.user_id=?
    LEFT JOIN schedules t ON ? AND t.school_id=s.id AND t.revision=s.active_revision
    WHERE s.id=? AND s.active=1`).get(userId,Number(includeSchedule),schoolId);
  if(!row)missing();
  return {id:row.id,profile:JSON.parse(row.profile),role:row.role,revision:row.revision,
    schedule:row.data===null?null:JSON.parse(row.data)};
}

// An admin edits the specific list they reviewed. Include the school ID,
// roles and account status so even operator changes invalidate a stale form.
// Timetable edits are independent and never invalidate a member list.
function memberList(db,id){
  const members=db.prepare(`SELECT u.id,u.username,m.role,u.active FROM memberships m
    JOIN users u ON u.id=m.user_id WHERE m.school_id=? ORDER BY u.username`).all(id);
  return {members,etag:'"'+digest(JSON.stringify([id,members]))+'"'};
}

function checkRevision(body,school){
  if(!Number.isSafeInteger(body.revision))invalid();
  if(body.revision!==school.revision)reject(409,'stale_revision');
}

function publish(db,school,userId,body){
  if(!exactFields(body,['revision','schedule']))invalid();
  checkRevision(body,school);
  const {schedule}=body;
  try{validatePublic(schedule,school.profile);}catch{reject(400,'invalid_schedule');}
  // Edition is content-derived. A file cannot choose its school, author or revision.
  schedule.edition='000000000000';
  schedule.edition=digest(JSON.stringify(schedule)).slice(0,12);
  const next=school.revision+1;
  db.prepare(`INSERT INTO schedules(school_id,revision,published_by,published_at,profile,data)
    VALUES (?,?,?,?,?,?)`).run(school.id,next,userId,Date.now(),JSON.stringify(school.profile),JSON.stringify(schedule));
  db.prepare('UPDATE schools SET revision=?,active_revision=? WHERE id=?').run(next,next,school.id);
}

function updateProfile(db,school,body){
  if(!exactFields(body,['revision','profile','archive'])||typeof body.archive!=='boolean')invalid();
  checkRevision(body,school);
  try{validateProfile(body.profile);}catch{reject(400,'invalid_profile');}
  if(school.schedule&&!body.archive){
    try{validatePublic(school.schedule,body.profile);}catch{reject(409,'incompatible_schedule');}
  }
  db.prepare(`UPDATE schools SET profile=?,revision=revision+1,
    active_revision=CASE WHEN ? THEN NULL ELSE active_revision END WHERE id=?`)
    .run(JSON.stringify(body.profile),Number(body.archive),school.id);
}

// Resolve both identity and live membership inside the same transaction as
// the operation. A browser's selected school is never an authority.
export function schoolRequest(db,token,method,path,body,{account,ifMatch}={}){
  return transaction(db,method!=='GET',()=>{
    const user=session(db,token);
    if(path==='/api/session' && method==='GET')return {user:user??null,schools:user?schoolsFor(db,user.id):[]};
    if(!user)reject(401,'sign_in');
    // A different tab can change the cookie while a form is still open.
    // An expected account can only narrow the cookie's authority.
    if(account!==undefined && account!==user.id)reject(409,'account_changed');
    if(path==='/api/schools' && method==='GET')return {schools:schoolsFor(db,user.id)};
    const match=/^\/api\/schools\/([^/]+)(?:\/(profile|schedule|members)(?:\/([a-f0-9-]{36}))?)?$/.exec(path);
    if(!match||!schoolIdPattern.test(match[1]))missing();
    const [,id,resource,target]=match;
    const includeSchedule=method==='GET' ? !resource || resource==='schedule' : resource==='profile';
    const school=currentSchool(db,id,user.id,includeSchedule);
    if(resource==='members'){
      if(school.role!=='admin')reject(403,'forbidden');
      if(!target && method==='GET')return memberList(db,id);
      if(!target||!['PUT','DELETE'].includes(method))missing();
      if(method==='PUT' && (!exactFields(body,['role']) || typeof body.role!=='string'))invalid();
      if(!ifMatch)reject(428,'stale_members');
      if(ifMatch!==memberList(db,id).etag)reject(412,'stale_members');
      changeMembership(db,id,target,method==='DELETE'?null:body.role);
      return {ok:true};
    }
    if(target)missing();
    if(method==='GET'){
      if(!resource)return school;
      return {id,revision:school.revision,[resource]:school[resource]};
    }
    if(method!=='PUT'||!resource)missing();
    if(resource==='schedule'){
      if(!['publisher','admin'].includes(school.role))reject(403,'forbidden');
      publish(db,school,user.id,body);
    }else{
      if(school.role!=='admin')reject(403,'forbidden');
      updateProfile(db,school,body);
    }
    return currentSchool(db,id,user.id);
  });
}
