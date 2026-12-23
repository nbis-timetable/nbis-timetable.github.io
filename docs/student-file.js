// Portable files contain the presentation settings needed by an offline
// reader. They are never a server publication or proof of school membership.
import {NBIS,exactFields,validateProfile} from './profile.js';
import {validatePublic} from './public-schema.js';
import {publicRelease} from './public-export.js';

const format='classframe-student-v1';
export const maxStudentBytes=1024*1024;

export function studentCopy(data){
  // Older NBIS exports work as-is and retain NBIS split-lunch behavior.
  if(data?.schema===1)return {profile:NBIS,schedule:validatePublic(data)};
  if(!exactFields(data,['format','profile','schedule']) || data.format!==format ||
    data.schedule?.schema!==2)throw Error('Choose a Classframe school file.');
  const profile=validateProfile(data.profile);
  const schedule=validatePublic(data.schedule,profile);
  return {profile,schedule};
}

export async function schoolFile(version){
  const schedule=await publicRelease(version);
  // Lunch can change during review. Do not reintroduce a deleted break
  // from the template when the file is opened in the student viewer.
  const data=version.schema===3?
    {format,profile:{...version.profile,lunch:schedule.lunch},schedule}:schedule;
  studentCopy(data);
  const text=JSON.stringify(data);
  if(new TextEncoder().encode(text).length>maxStudentBytes)throw Error('School files must be at most 1 MiB.');
  return text;
}

export async function readStudentFile(file){
  if(!file.size || file.size>maxStudentBytes)throw Error('Choose a school file up to 1 MiB.');
  const data=JSON.parse(await file.text());
  const {profile,schedule}=studentCopy(data);
  // A supplied school name or edition is not a unique key. Only identical
  // files can reuse a local copy, even with two schools of the same name.
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const id=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  return {id,data,profile,schedule};
}
