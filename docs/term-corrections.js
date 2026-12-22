// Corrections confirmed for the printed November 2026 timetable only.
const labels=['1','2','3','4','5','6','6-2','7','8','9','10','11'];
export function applyTermCorrections(v){
  if(v?.schema!==2||v.id!=='nbis-2026-11-23'||v.termCorrections===1)return false;
  const teacherAt=new Map(v.teachers.map(t=>[t.row,t.subject]));
  let changed=false;
  for(const [day,d] of v.days.entries()){
    for(const c of d.cells){
      const column=labels.indexOf(c.period);
      if(c.id!==[day,c.row-1,column].join('-')||c.original!==c.raw||c.subjectOverride||!c.classes.length)continue;
      const pe=c.row===14 && teacherAt.get(c.row)==='Physical education';
      if(pe && c.category==='ЭМ' && /^\d+abne$/.test(c.raw)){
        c.category='Standard';
      }else if(c.category==='ЭМ' && (pe||teacherAt.get(c.row)==='Biology')){
        c.subjectOverride='Health';
      }else{
        const electives=(day===1&&c.period==='9')||(day===4&&['3','4'].includes(c.period));
        if(!electives||c.category!=='IGCSE'||!/^9ab(?:\d+|ne)$/.test(c.raw))continue;
        if(c.row===5 && teacherAt.get(c.row)==='History social science')c.subjectOverride='Business';
        else if(c.row===13 && teacherAt.get(c.row)==='Art design')c.subjectOverride='Art';
        else if(!pe)continue;
      }
      if(pe && c.raw.endsWith('ne') && c.status==='review'){
        c.status='verified';
        c.roomStatus='review';
      }
      changed=true;
    }
  }
  v.termCorrections=1;
  return changed;
}
