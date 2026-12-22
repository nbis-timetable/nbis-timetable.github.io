import {makeCanvas,canvasData,rectify,suggestCorners,snapHorizontalRules,detectGrid} from './scanner-geometry.js';
import {weekdays as DAY_NAMES} from './timetable.js';
import {NBIS} from './profile.js';

const CORNERS=['Top left','Top right','Bottom right','Bottom left'];
const NS='http://www.w3.org/2000/svg';
const scannerLabels={
  "Choose a photo up to 16 MiB.": "16 МиБ хүртэл хэмжээтэй зураг сонгоно уу.",
  "Choose a valid PNG, JPEG or WebP photo.": "PNG, JPEG эсвэл WebP зураг сонгоно уу.",
  "Use a readable image at least 64 pixels on each side and up to 32 megapixels.": "Тал бүр нь 64 пикселээс их, 32 мегапиксел хүртэлх уншигдах зураг ашиглана уу.",
  "The grid lines are too close together. Adjust the crop or the row and column count.": "Хүснэгтийн зураасууд хэт ойрхон байна. Хүрээ эсвэл мөр, баганын тоог тохируулна уу.",
  "Local OCR stopped responding. Try a sharper or smaller photograph.": "Зураг таних сан хариу өгөхгүй байна. Илүү тод эсвэл жижиг зургаар оролдоно уу.",
  "The scanner could not start. Reconnect and save the scanner for offline use, then try again.": "Зураг таних санг ачаалж чадсангүй. Интернэтэд холбогдож, зураг таних багцыг татаж аваад дахин оролдоно уу.",
  "Local OCR failed. Try again with a clearer crop.": "Зургийг уншиж чадсангүй. Илүү тод хэсгийг сонгоод дахин оролдоно уу.",
  "Top left": "Зүүн дээд",
  "Top right": "Баруун дээд",
  "Bottom right": "Баруун доод",
  "Bottom left": "Зүүн доод",
  "Select teacher information": "Багшийн мэдээллийг сонгох",
  "Outline the numbered rows from the number column through the subject column. Exclude headings and weekday lessons.": "Дугаарын баганаас хичээлийн багана хүртэлх багшийн мөрүүдийг хүрээлнэ үү. Гарчиг болон өдрийн хичээлийг оруулахгүй.",
  "Outline only this weekday’s lesson cells, from the first teacher through the last. Keep the headers above the top edge.": "Зөвхөн энэ өдрийн хичээлийн нүднүүдийг эхний багшаас сүүлийн багш хүртэл хүрээлнэ үү. Гарчгийг дээд ирмэгийн гадна үлдээнэ үү.",
  "Drag a corner, or choose its name and tap its position. Use the coordinate fields for fine adjustments.": "Буланг чирэх эсвэл нэрийг нь сонгоод байрлалыг дарна уу. Нарийвчлан тохируулахдаа координатыг өөрчилнө үү.",
  "Corner": "Булан",
  "Rotate 90°": "90° эргүүлэх",
  "Check grid": "Хүснэгтийг шалгах",
  "Cancel scan": "Уншилт цуцлах",
  "Check row and column alignment": "Мөр, баганын байрлалыг шалгах",
  "Row": "Мөр",
  "Column": "Багана",
  "Teacher rows": "Багшийн мөр",
  "Text language": "Бичвэрийн хэл",
  "Period IDs": "Цагийн дугаар",
  "Detect lines again": "Зураасыг дахин таних",
  "Choose Row or Column, then drag the nearest line. You can also set its position as a percentage.": "Мөр эсвэл баганыг сонгоод тохирох зураасыг чирнэ үү. Байрлалыг хувиар оруулж болно.",
  "Adjust": "Тохируулах",
  "Boundary": "Хил",
  "Position %": "Байрлал %",
  "Read selected cells": "Сонгосон нүднүүдийг унших",
  "Change crop": "Хүрээг солих",
  "Confirm the printed period times": "Зураг дээрх цагийг батлах",
  "Compare these readings with the photograph. Complete missing times before accepting the weekday. The suggested times appear below each unreadable heading.": "Зурагтай тулган цагуудыг шалгана уу. Дутуу цагийг нөхөж өдрийг батална уу. Санал болгох цагийг гарчгийн доор харуулав.",
  "Check the time against the photo.": "Цагийг зурагтай тулган шалгана уу.",
  "Use prior times": "Өмнөх цагийг ашиглах",
  "Period": "Цаг",
  "Printed heading": "Зураг дахь гарчиг",
  "Start": "Эхлэх",
  "End": "Дуусах",
  "Confirm period times": "Цагийг батлах",
  "Reading photograph": "Зураг уншиж байна",
  "Loading local OCR": "Зураг таних санг ачаалж байна",
  "Opening photograph": "Зургийг нээж байна",
  "Correcting image perspective": "Зургийн өнцгийг засаж байна",
  "Reading teacher rows": "Багшийн мөрүүдийг уншиж байна",
  "Reading period headers": "Цагийн гарчгийг уншиж байна",
  "Place all four corners in clockwise order.": "Дөрвөн буланг цагийн зүүний дагуу байрлуулна уу.",
  "Enter 1 to 180 teacher rows.": "Багшийн мөрийн тоог 1–180 хооронд оруулна уу.",
  "Enter the unique period labels, in printed order.": "Давхцахгүй цагийн дугааруудыг зурагт хэвлэсэн дарааллаар оруулна уу.",
  "Check the updated lines, then read the cells.": "Шинэ зураасуудыг шалгаад нүднүүдийг уншуулна уу.",
  "Each period needs a unique ID and an end time later than its start.": "Цаг бүр ялгаатай дугаартай, дуусах цаг нь эхлэх цагаас хойш байх ёстой."
};
const scanDays=['Даваа','Мягмар','Лхагва','Пүрэв','Баасан','Бямба','Ням'];
export function scanText(value){
  if(typeof document==='undefined'||document.documentElement.lang!=='mn' || typeof value!=='string')return value;
  const text=value.trim();
  if(scannerLabels[text])return scannerLabels[text];
  const idx=DAY_NAMES.findIndex(d=>text.includes(d));
  if(idx>=0 && text.startsWith('Select the '))return scanDays[idx]+' гарагийн хүснэгтийг сонгох';
  if(idx>=0 && text.startsWith('Reading '))return scanDays[idx]+' гарагийн нүднүүдийг уншиж байна';
  if(text.startsWith('After '))return text.slice(6)+'-ийн дараа';
  if(text.startsWith('Prior definition '))return 'Өмнөх цаг '+text.slice(17);
  return value;
}
export const aborted=()=>new DOMException('Scan cancelled.','AbortError');
export function el(tag,txt,attrs={}) {
  const node=document.createElement(tag);
  if(txt!=null)node.textContent=scanText(txt);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  return node;
}
function button(txt,fn){const b=el('button',txt,{type:'button'});b.addEventListener('click',fn);return b;}
function field(label,input){const n=el('label',label+' ');n.append(input);return n;}
export function attachStyle(){
  if(document.querySelector('link[data-scan-style]'))return;
  const link=el('link',null,{rel:'stylesheet',href:new URL('./scanner.css',import.meta.url).href,'data-scan-style':''});
  document.head.append(link);
}
export function frame(mount,title){
  const section=el('section',null,{'class':'scan-frame'});
  section.append(el('h3',title));mount.replaceChildren(section);return section;
}
function stage(signal,render){
  return new Promise((resolve,reject)=>{
    const onAbort=()=>finish(reject,aborted());
    function finish(fn,v){signal?.removeEventListener('abort',onAbort);fn(v);}
    if(signal?.aborted)return reject(aborted());
    signal?.addEventListener('abort',onAbort,{once:true});
    render(v=>finish(resolve,v),()=>finish(reject,aborted()));
  });
}
function numeric(v,step='0.1'){const a=el('input',null,{type:'number',step});a.value=v;return a;}
function bar(...nodes){const x=el('div',null,{class:'scan-controls'});x.append(...nodes);return x;}
function surface(canvas,description) {
  const holder=el('div',null,{class:'scan-picture'}),overlay=document.createElementNS(NS,'svg');
  overlay.setAttribute('viewBox',`0 0 ${canvas.width} ${canvas.height}`);
  overlay.setAttribute('aria-label',description);overlay.setAttribute('role','img');
  holder.append(canvas,overlay);return {holder,overlay};
}
function svgNode(name,attrs){const n=document.createElementNS(NS,name); for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;}
function coords(e,s,canvas){
  const rect=s.getBoundingClientRect();
  return {x:Math.max(0,Math.min(canvas.width-1,(e.clientX-rect.left)/rect.width*canvas.width)),y:Math.max(0,Math.min(canvas.height-1,(e.clientY-rect.top)/rect.height*canvas.height))};
}
function shapeValid(q) {
  return q.every((p,i)=>{
    const a=q[(i+1)%4],b=q[(i+2)%4];return (a.x-p.x)*(b.y-a.y)-(a.y-p.y)*(b.x-a.x)>2;
  });
}
async function selectRegion(original,options,turns) {
  const {kind,day,teachers,periods,mount,signal}=options;
  let src=original;
  return stage(signal,(done,cancel)=>{
    function render(){
      const ratio=Math.min(1,700/src.width,950/src.height),thumb=makeCanvas(src.width*ratio,src.height*ratio);
      thumb.getContext('2d').drawImage(src,0,0,thumb.width,thumb.height);
      const source=canvasData(src);
      let points=suggestCorners(canvasData(thumb),kind,periods?.length||12,kind==='day'?teachers.length:0)
        .map(p=>({x:p.x*src.width/thumb.width,y:p.y*src.height/thumb.height}));
      points=snapHorizontalRules(source,points,kind==='day'?teachers.length:0);
      const sec=frame(mount,kind==='teachers'?'Select teacher information':'Select the '+DAY_NAMES[day]+' grid');
      sec.append(el('p',kind==='teachers'?
        'Outline the numbered rows from the number column through the subject column. Exclude headings and weekday lessons.':
        'Outline only this weekday’s lesson cells, from the first teacher through the last. Keep the headers above the top edge.'));
      sec.append(el('p','Drag a corner, or choose its name and tap its position. Use the coordinate fields for fine adjustments.'));
      const {holder,overlay}=surface(src,'Four-corner timetable crop');
      const sel=el('select');CORNERS.forEach((n,i)=>sel.append(el('option',n,{value:i})));
      const xp=numeric(0),yp=numeric(0),error=el('p','',{role:'alert'});
      function draw(){
        overlay.replaceChildren();
        overlay.append(svgNode('polygon',{points:points.map(p=>p.x+','+p.y).join(' '),class:'scan-outline'}));
        points.forEach((p,i)=>{
          overlay.append(svgNode('circle',{cx:p.x,cy:p.y,r:Math.max(8,src.width*.012),class:i===Number(sel.value)?'scan-handle selected':'scan-handle'}));
        });
        xp.value=(points[sel.value].x*100/src.width).toFixed(2);yp.value=(points[sel.value].y*100/src.height).toFixed(2);
      }
      let active=null;
      overlay.addEventListener('pointerdown',e=>{
        const p=coords(e,overlay,src), threshold=src.width*30/overlay.getBoundingClientRect().width;
        const nearest=points.map((q,i)=>[i,Math.hypot(q.x-p.x,q.y-p.y)]).sort((a,b)=>a[1]-b[1])[0];
        active=nearest[1]<threshold?nearest[0]:Number(sel.value);sel.value=active;
        points[active]=p;overlay.setPointerCapture(e.pointerId);draw();
      });
      overlay.addEventListener('pointermove',e=>{if(active!==null){points[active]=coords(e,overlay,src);draw();}});
      overlay.addEventListener('pointerup',()=>{active=null;});
      sel.addEventListener('change',draw);
      [xp,yp].forEach(n=>n.addEventListener('change',()=>{
        if(!Number.isFinite(xp.valueAsNumber)||!Number.isFinite(yp.valueAsNumber))return;
        points[sel.value]={x:Math.max(-.15,Math.min(1.15,xp.valueAsNumber/100))*src.width,y:Math.max(-.15,Math.min(1.15,yp.valueAsNumber/100))*src.height};draw();
      }));
      const turn=button('Rotate 90°',()=>{
        const c=makeCanvas(src.height,src.width),ct=c.getContext('2d');
        ct.translate(c.width,0);ct.rotate(Math.PI/2);ct.drawImage(src,0,0);src=c;turns=(turns+1)%4;render();
      });
      const next=button('Check grid',()=>{
        if(!shapeValid(points)){error.textContent=scanText('Place all four corners in clockwise order.');return;}
        done({src,turns,source,corners:points,teacherColumns:3});
      });
      sec.append(holder,bar(field('Corner',sel),field('X %',xp),field('Y %',yp),turn),error,bar(next,button('Cancel scan',cancel)));
      draw();
    }
    render();
  });
}
function periodIds(options){
  return (options.periods?.length?options.periods:options.profile?.periods??NBIS.periods).map(p=>String(p.id));
}
async function selectGrid(image,options,teacherColumns){
  const {mount,signal,kind,teachers}=options, data=canvasData(image);
  let ids=periodIds(options),grid=detectGrid(data,kind,kind==='day'?teachers.length:0,kind==='teachers'?teacherColumns:ids.length);
  if(grid.ys.length<2)grid.ys=[0,image.height-1];
  return stage(signal,(done,cancel)=>{
    const sec=frame(mount,'Check row and column alignment');
    const {holder,overlay}=surface(image,'Rectified timetable with detected row and column boundaries');
    const label=el('p');
    const count=numeric(grid.ys.length-1,'1');count.min=1;count.max=180;count.disabled=kind==='day';
    const periodField=el('input',null,{type:'text'});periodField.value=ids.join(', ');
    const sel=el('select'),line=el('select'),pos=numeric(0),msg=el('p','',{role:'alert'});
    sel.append(el('option','Row',{value:'ys'}),el('option','Column',{value:'xs'}));
    function draw(){
      const selected=Number(line.value),axis=sel.value;
      overlay.replaceChildren();
      for(const key of ['xs','ys']){
        grid[key].forEach((n,i)=> {
          const attrs=key==='xs'?{x1:n,x2:n,y1:0,y2:image.height}:{x1:0,x2:image.width,y1:n,y2:n};
          overlay.append(svgNode('line',{...attrs,class:(axis===key&&selected===i)?'scan-grid selected':'scan-grid'}));
        });
      }
      const n=grid[axis][selected];pos.value=Number.isFinite(n)?(n*100/(axis==='xs'?image.width:image.height)).toFixed(2):'';
      label.textContent=document.documentElement.lang==='mn'?(grid.ys.length-1)+' багшийн мөр × '+(grid.xs.length-1)+' багана. Хоосон мөрийг оруулж, зураас бүрийг зурагтай тааруулна уу.':(grid.ys.length-1)+' teacher rows × '+(grid.xs.length-1)+' columns. Align each rule to the photo. Blank rows count.';
    }
    function populate(){
      line.replaceChildren();
      for(let i=1;i<grid[sel.value].length-1;i++)line.append(el('option','After '+i,{value:i}));
      draw();
    }
    function move(value){
      const key=sel.value,vs=grid[key],i=Number(line.value);
      if(!(i>0&&i<vs.length-1&&Number.isFinite(value)))return;
      vs[i]=Math.round(Math.min(vs[i+1]-3,Math.max(vs[i-1]+3,value)));draw();
    }
    sel.addEventListener('change',populate);line.addEventListener('change',draw);pos.addEventListener('change',()=>move(pos.valueAsNumber*(sel.value==='xs'?image.width:image.height)/100));
    overlay.addEventListener('pointerdown',e=>{
      const p=coords(e,overlay,image),n=sel.value==='xs'?p.x:p.y;
      const values=grid[sel.value];
      const closest=values.slice(1,-1).map((v,i)=>[i+1,Math.abs(v-n)]).sort((a,b)=>a[1]-b[1])[0];
      if(!closest)return;
      line.value=closest[0];move(n);overlay.setPointerCapture(e.pointerId);
    });
    overlay.addEventListener('pointermove',e=>{if(overlay.hasPointerCapture(e.pointerId)){const p=coords(e,overlay,image);move(sel.value==='xs'?p.x:p.y);}});
    function rebuild(){
      const n=count.valueAsNumber;
      if(!Number.isInteger(n)||n<1||n>180){msg.textContent=scanText('Enter 1 to 180 teacher rows.');return false;}
      const next=periodField.value.split(',').map(x=>x.trim()).filter(Boolean);
      if(kind==='day'&&(!next.length || next.length>50 || new Set(next).size!==next.length)){msg.textContent=scanText('Enter the unique period labels, in printed order.');return false;}
      ids=next;grid=detectGrid(data,kind,n,kind==='day'?ids.length:teacherColumns);msg.textContent='';populate();return true;
    }
    const fields=bar(field('Teacher rows',count));
    const language=el('select');
    for(const [value,label] of [['both','English + Монгол'],['eng','English'],['mon','Монгол']]){
      // Standard NBIS class codes always require the Latin alphabet.
      if(value==='mon' && kind==='day' && !options.profile)continue;
      language.append(el('option',label,{value}));
    }
    language.value=options.language||'both';
    fields.append(field('Text language',language));
    if(kind==='day')fields.append(field('Period IDs',periodField));
    fields.append(button('Detect lines again',rebuild));sec.append(label,holder,fields);
    sec.append(el('p','Choose Row or Column, then drag the nearest line. You can also set its position as a percentage.'),bar(field('Adjust',sel),field('Boundary',line),field('Position %',pos)),msg);
    const next=button('Read selected cells',()=>{
      if(count.valueAsNumber!==grid.ys.length-1 || (kind==='day' && periodField.value.split(',').map(s=>s.trim()).join(',')!==ids.join(','))){
        if(rebuild())msg.textContent=scanText('Check the updated lines, then read the cells.');return;
      }
      if(grid.ys.length>181||grid.xs.length>51||[grid.xs,grid.ys].some(lines=>lines.some((v,i)=>i && v-lines[i-1]<5))){
        msg.textContent=scanText('The grid lines are too close together. Adjust the crop or the row and column count.');return;
      }
      const languages=['eng','mon'].includes(language.value)?[language.value]:['eng','mon'];
      done({grid,ids,image:data,languages});
    });
    sec.append(bar(next,button('Change crop',()=>done(null)),button('Cancel scan',cancel)));populate();
  });
}
export async function calibrate(original,options){
  let turns=0;
  for(;;){
    const region=await selectRegion(original,options,turns);
    const {src,source,corners,teacherColumns}=region;
    turns=region.turns;
    options.onProgress?.(scanText('Correcting image perspective'));
    const image=rectify(source,corners),structure=await selectGrid(image,options,teacherColumns);
    if(structure)return {source,corners,turns,...structure};
    original=src;
  }
}
export async function reviewHeaders(periods,options){
  return stage(options.signal,(done,cancel)=>{
    const sec=frame(options.mount,'Confirm the printed period times');
    sec.append(el('p','Compare these readings with the photograph. Complete missing times before accepting the weekday. The suggested times appear below each unreadable heading.'));
    const wrap=el('div',null,{class:'scan-scroll'}),table=el('table'),head=el('tr');
    ['Period','Printed heading','Start','End'].forEach(s=>head.append(el('th',s)));table.append(head);wrap.append(table);
    const inputs=periods.map((p,i)=>{
      const tr=el('tr'),ref=options.periods?.find(q=>String(q.id)===p.id);
      const id=el('input',null,{'aria-label':'Period ID '+(i+1),value:p.id});
      const a=el('input',null,{type:'time','aria-label':'Start for period '+p.id}),b=el('input',null,{type:'time','aria-label':'End for period '+p.id});
      a.value=p.start||'';b.value=p.end||'';
      const cells=[id,p.thumb,a,b];
      for(const item of cells){const td=el('td');td.append(item);tr.append(td);}
      const changed=ref && (p.start!==ref.start || p.end!==ref.end);
      if(!p.start || !p.end || changed || p.confidence<60){
        tr.children[1].append(el('small','Check the time against the photo.',{class:'flag'}));
        if(ref)tr.children[1].append(el('small','Prior definition '+ref.start+'–'+ref.end));
        if(ref && (!p.start || !p.end))tr.children[1].append(button('Use prior times',()=>{
          a.value=ref.start;b.value=ref.end;
        }));
      }
      table.append(tr);return {id,a,b};
    });
    const msg=el('p','',{role:'alert'});
    sec.append(wrap,msg,bar(button('Confirm period times',()=>{
      const values=periods.map((p,i)=>{
        const id=inputs[i].id.value.trim();
        // The daily view and student export prefer printedId. An explicit
        // correction must take precedence over a misread numeric heading.
        return {...p,id,printedId:id===p.id?p.printedId:id,
          start:inputs[i].a.value,end:inputs[i].b.value,status:'verified'};
      });
      if(values.some(p=>!p.id||!p.start||!p.end||p.end<=p.start)||new Set(values.map(p=>p.id)).size!==values.length){msg.textContent=scanText('Each period needs a unique ID and an end time later than its start.');return;}
      if(options.profile && values.some(p=>!options.profile.periods.some(q=>q.id===p.id))){
        msg.textContent=scanText('Enter the unique period labels, in printed order.')+' '+options.profile.periods.map(p=>p.id).join(', ');
        return;
      }
      done(values.map(({thumb,...p})=>p));
    }),button('Cancel scan',cancel)));
  });
}
