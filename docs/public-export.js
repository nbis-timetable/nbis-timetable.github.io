import {validateVersion,needsReview} from './model.js';
import {CLASSES,canonicalSubject,validatePublic} from './public-schema.js';

export async function publicRelease(version){
  validateVersion(version);
  const roster=new Map(version.teachers.map(t=>[t.row,t]));
  const days=version.days.map(day=>({periods:day.periods.map(p=>{
    const lessons=[],review=new Set();
    for(const c of day.cells.filter(c=>c.period===p.id)){
      if(c.category==='Meeting')continue;
      const teacher=roster.get(c.row);
      const name=canonicalSubject(c.subjectOverride||teacher.subject);
      if(needsReview(version,c)||teacher.status!=='verified'||(c.classes.length&&!name)){
        const affected=c.classes.length?c.classes:CLASSES;
        for(const klass of affected)review.add(klass);
        continue;
      }
      if(c.classes.length)lessons.push({subject:name,category:c.category,classes:[...c.classes]});
    }
    return {id:p.id,label:/^\d{1,2}(?:-\d{1,2})?$/.test(p.printedId)?p.printedId:p.id,start:p.start,end:p.end,lessons,review:[...review]};
  })}));
  const release={schema:1,year:version.year.trim(),term:version.term.trim(),edition:'000000000000',days,lunch:{...version.lunch}};
  validatePublic(release);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(release)));
  release.edition=Array.from(new Uint8Array(digest).slice(0,6),b=>b.toString(16).padStart(2,'0')).join('');
  return release;
}
