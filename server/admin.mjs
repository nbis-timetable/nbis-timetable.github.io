// Local operator tools. No password in command-line arguments or output.
import {readFileSync,writeFileSync} from 'node:fs';
import {backup} from 'node:sqlite';
import {openDatabase,privatePath,setPassword,createSchool,grant,setActive} from './store.mjs';

const usage=`node server/admin.mjs init
  add-user USERNAME                 read password from standard input
  password USERNAME                 reset password and revoke sessions
  create-school SCHOOL ADMIN PROFILE.json
  grant SCHOOL USERNAME viewer|publisher|admin
  disable-user USERNAME | enable-user USERNAME
  disable-school SCHOOL | enable-school SCHOOL
  revoke-sessions                   sign out all accounts
  backup NEW_FILE`;

async function main([command,...args]){
  const count={init:0,'add-user':1,password:1,'create-school':3,grant:3,
    'disable-user':1,'enable-user':1,'disable-school':1,'enable-school':1,'revoke-sessions':0,backup:1};
  if(!Object.hasOwn(count,command)||args.length!==count[command])throw Error(usage);
  const db=openDatabase();
  try{
    if(command==='init')console.log('School database ready.');
    else if(command==='add-user'||command==='password'){
      if(process.stdin.isTTY)throw Error('Pipe a password on standard input. See SCHOOLS.md.');
      const password=readFileSync(0,'utf8').replace(/\r?\n$/,'');
      const id=await setPassword(db,args[0],password,command==='add-user');
      console.log('Account ID',id);
    }else if(command==='create-school'){
      createSchool(db,args[0],JSON.parse(readFileSync(args[2],'utf8')),args[1]);
      console.log('School created.');
    }else if(command==='grant'){
      grant(db,...args);
      console.log('Membership saved.');
    }else if(command==='revoke-sessions'){
      db.exec('DELETE FROM sessions');
      console.log('Sessions revoked.');
    }else if(command==='backup'){
      const path=privatePath(args[0]);
      writeFileSync(path,'',{flag:'wx',mode:0o600});
      await backup(db,path);
      // Restoring a backup must not revive sessions that have since been revoked.
      const copy=openDatabase(path);
      try{
        copy.exec('DELETE FROM sessions');
        if(copy.prepare('PRAGMA quick_check').get().quick_check!=='ok' ||
           copy.prepare('PRAGMA foreign_key_check').all().length)throw Error('Backup failed validation.');
      }finally{copy.close();}
      console.log('Backup complete. Protect this file as private data.');
    }else{
      const [action,type]=command.split('-');
      setActive(db,type,args[0],action==='enable');
      console.log('Status updated.');
    }
  }finally{db.close();}
}

process.umask(0o077);
main(process.argv.slice(2)).catch(error=>{
  console.error(error.message);
  process.exitCode=1;
});
