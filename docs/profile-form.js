import {NBIS,validateProfile} from './profile.js';
import {$,esc,control,T,dayLabel,label} from './ui.js';

export function profileFields(p=NBIS){
  const input=(id,value)=>'<input required id="'+id+'" value="'+esc(value)+'">';
  return '<div class="formgrid">'+
    label(T('School name','Сургуулийн нэр'),input('schoolName',p.name))+
    label(T('Mongolian name (optional)','Монгол нэр (заавал биш)'),'<input id="schoolNameMn" value="'+esc(p.nameMn)+'">')+
    label(T('Time zone (e.g. Asia/Tokyo)','Цагийн бүс (жишээ нь Asia/Tokyo)'),input('schoolZone',p.timeZone))+
    '</div>'+label(T('Classes, separated by commas','Ангиудыг таслалаар тусгаарлана'),input('schoolClasses',p.classes.join(', ')))+
    '<fieldset class="schooldays"><legend>'+T('School days','Хичээлийн өдрүүд')+'</legend>'+
    Array.from({length:7},(_,i)=>'<label class="check"><input type="checkbox" id="weekday'+i+'" '+
      (p.weekdays.includes(i)?'checked':'')+'> '+dayLabel(i)+'</label>').join('')+'</fieldset>'+
    '<div class="formgrid">'+
    label(T('Periods · ID | start | end','Цагууд · дугаар | эхлэх | дуусах'),
      '<textarea required id="schoolPeriods" rows="6" spellcheck="false">'+
      esc(p.periods.map(({id,start,end})=>[id,start,end].join(' | ')).join('\n'))+'</textarea>')+
    label(T('Lunch · class | period ID (optional)','Үдийн завсарлага · анги | цагийн дугаар (заавал биш)'),
      '<textarea id="schoolLunch" rows="6" spellcheck="false">'+
      esc(Object.entries(p.lunch).map(pair=>pair.join(' | ')).join('\n'))+'</textarea>')+
    '</div><small>'+T('Use one line per entry and 24-hour times. Use the same class and period labels throughout.',
      'Мөр бүрд нэг бичлэг оруулж, цагийг 24 цагийн хэлбэрээр бичнэ үү. Анги, цагийн дугаарыг ижил бичнэ үү.')+'</small>';
}

export function readProfile(){
  const value=id=>control(id).value.trim();
  const rows=(id,width)=>value(id).split('\n').filter(line=>line.trim()).map(line=>{
    const parts=line.split('|').map(item=>item.trim());
    if(parts.length!==width || parts.some(item=>!item))
      throw Error(T('Use | between fields on each line.','Мөр бүрийн утгуудыг | тэмдгээр тусгаарлана уу.'));
    return parts;
  });
  const lunch=rows('schoolLunch',2);
  if(new Set(lunch.map(([klass])=>klass)).size!==lunch.length)
    throw Error(T('Enter each class lunch once.','Ангийн үдийн завсарлагыг нэг удаа оруулна уу.'));
  const profile={
    name:value('schoolName'),nameMn:value('schoolNameMn'),timeZone:value('schoolZone'),
    classes:value('schoolClasses').split(',').map(k=>k.trim()),
    weekdays:Array.from({length:7},(_,i)=>i).filter(i=>$('weekday'+i).checked),
    periods:rows('schoolPeriods',3).map(([id,start,end])=>({id,start,end})),
    lunch:Object.fromEntries(lunch)
  };
  try{return validateProfile(profile)}
  catch(error){
    if(error instanceof RangeError || error.message==='Invalid time zone.')
      throw Error(T('Enter a valid time zone such as Asia/Tokyo.','Asia/Tokyo зэрэг зөв цагийн бүс оруулна уу.'));
    throw Error(T(error.message,'Сургуулийн нэр, анги, өдрүүд, цаг, үдийн завсарлагыг шалгана уу.'));
  }
}
