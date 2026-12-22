import {validateVersion,needsReview} from './model.js';
import {canonicalSubject,validatePublic} from './public-schema.js';
import {profileFor} from './profile.js';

export async function publicRelease(version){
  validateVersion(version);
  const profile=profileFor(version),custom=version.schema===3;
  const roster=new Map(version.teachers.map(t=>[t.row,t]));
  const days=version.days.map((day,i)=>({...(custom?{weekday:profile.weekdays[i]}:{}),periods:day.periods.map(p=>{
    const lessons=[],review=new Set();
    for(const c of day.cells.filter(c=>c.period===p.id)){
      if(c.category==='Meeting' && c.status==='verified')continue;
      const teacher=roster.get(c.row);
      const name=canonicalSubject(c.subjectOverride||teacher.subject);
      if(needsReview(version,c)||teacher.status!=='verified'||(c.classes.length&&!name)){
        const affected=c.classes.length?c.classes:profile.classes;
        for(const klass of affected)review.add(klass);
        continue;
      }
      if(c.classes.length)lessons.push({subject:name,category:c.category,classes:[...c.classes]});
    }
    return {id:p.id,label:/^\d{1,2}(?:-\d{1,2})?$/.test(p.printedId)?p.printedId:p.id,start:p.start,end:p.end,lessons,review:[...review]};
  })}));
  const release={schema:custom?2:1,year:version.year.trim(),term:version.term.trim(),edition:'000000000000',days,lunch:{...version.lunch}};
  validatePublic(release,custom?profile:undefined);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(release)));
  release.edition=Array.from(new Uint8Array(digest).slice(0,6),b=>b.toString(16).padStart(2,'0')).join('');
  return release;
}
