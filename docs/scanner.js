import {makeCanvas,canvasData,project,rectify,rulePixel,localRulings,mergedGroups} from './scanner-geometry.js';
import {normalized,scaleCrop,photoDimensions,adjustInk,splitLabel} from './scanner-image.js';
import {timetableCode,classLookup,parseRaw} from './model.js';
import {clockTime,weekdays as dayNames} from './timetable.js';
import {el,frame,attachStyle,calibrate,reviewHeaders,aborted,scanText} from './scanner-ui.js';

const OCR_BASE=new URL('./ocr/',import.meta.url).href;
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)]||0;
function cleanText(text){return String(text||'').normalize('NFC').replace(/[\u200b\ufeff]/gu,'').replace(/^[\s|]+|[\s|]+$/g,'').replace(/\s+/gu,' ').trim();}
const sizeError='Use a readable image at least 64 pixels on each side and up to 32 megapixels.';
function photoScale(w,h){
  const ratio=Math.min(1,3600/Math.max(w,h),Math.sqrt(9000000/(w*h)));
  if(w*h>32000000 || Math.min(w,h)*ratio<64)throw Error(scanText(sizeError));
  return ratio;
}
export async function checkPhotoFile(file){
  if(!file?.size || file.size>16*1024*1024)throw Error(scanText('Choose a photo up to 16 MiB.'));
  const header=new Uint8Array(await file.slice(0,file.type==='image/jpeg'?128*1024:32).arrayBuffer());
  const matches=(offset,bytes)=>bytes.every((b,i)=>header[offset+i]===b);
  const formats={
    'image/png':matches(0,[137,80,78,71,13,10,26,10]),
    'image/jpeg':matches(0,[255,216,255]),
    'image/webp':matches(0,[82,73,70,70])&&matches(8,[87,69,66,80])
  };
  if(formats[file.type]!==true)throw Error(scanText('Choose a valid PNG, JPEG or WebP photo.'));
  // Recheck the actual decoded size below even when metadata was available.
  const size=photoDimensions(header,file.type);
  if(size)photoScale(...size);
}
async function readPhoto(file,signal){
  await checkPhotoFile(file);
  if(signal?.aborted)throw aborted();
  const url=URL.createObjectURL(file),img=new Image();
  const cancel=()=>img.removeAttribute('src');
  signal?.addEventListener('abort',cancel,{once:true});
  try{
    img.src=url;
    await img.decode();
    if(signal?.aborted)throw aborted();
    // Browser image decoding applies EXIF orientation before drawing.
    const {naturalWidth:w,naturalHeight:h}=img;
    const ratio=photoScale(w,h);
    const c=makeCanvas(w*ratio,h*ratio),ctx=c.getContext('2d',{willReadFrequently:true});
    // Transparent PNG backgrounds would otherwise become black in rectification.
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,0,0,c.width,c.height);
    return c;
  }catch{
    if(signal?.aborted)throw aborted();
    throw Error(scanText(sizeError));
  }finally{
    signal?.removeEventListener('abort',cancel);
    img.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}
// Recreate a source crop only when requested. Store coordinates, never
// thousands of image thumbnails or a second copy of the photograph.
export async function sourceCrop(file,geometry,rect){
  const {turns,corners,sourceWidth,sourceHeight,rectifiedWidth:w,rectifiedHeight:h}=geometry;
  if(![0,1,2,3].includes(turns) || !Array.isArray(corners) || corners.length!==4 ||
    !corners.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)) ||
    !Array.isArray(rect) || rect.length!==4 || !rect.every(Number.isFinite) ||
    !(w>1 && h>1))throw Error('Invalid calibration.');
  const [x,y,width,height]=rect;
  const map=project(corners);
  const points=[[x,y],[x+width,y],[x+width,y+height],[x,y+height]].map(([a,b])=>{
    const {x:u,y:v}=map(a/(w-1),b/(h-1));
    if(!Number.isFinite(u)||!Number.isFinite(v))throw Error('Invalid source coordinates.');
    // Undo manual quarter turns while keeping the returned crop upright.
    switch(turns){
      case 1:return {x:v,y:sourceWidth-1-u};
      case 2:return {x:sourceWidth-1-u,y:sourceHeight-1-v};
      case 3:return {x:sourceHeight-1-v,y:u};
      default:return {x:u,y:v};
    }
  });
  const source=await readPhoto(file);
  if((turns%2?source.height:source.width)!==sourceWidth ||
    (turns%2?source.width:source.height)!==sourceHeight)throw Error('Different source photo.');
  return rectify(canvasData(source),points,720,300);
}
function bounds(group,grid,rulings) {
  const x=group.map(p=>p.c),y=group.map(p=>p.r),l=Math.min(...x),r=Math.max(...x)+1,t=Math.min(...y),b=Math.max(...y)+1;
  const {xs,ys}=grid;
  const left=rulings?Math.max(...rulings.vertical.slice(t,b).map(row=>row[l].at)):xs[l];
  const right=rulings?Math.min(...rulings.vertical.slice(t,b).map(row=>row[r].at)):xs[r];
  const top=rulings?Math.max(...rulings.horizontal.slice(l,r).map(col=>col[t].at)):ys[t];
  const bottom=rulings?Math.min(...rulings.horizontal.slice(l,r).map(col=>col[b].at)):ys[b];
  const cw=right-left,ch=bottom-top;
  const insetX=Math.min(4,Math.max(1.5,cw*.022)),insetY=Math.min(3.5,Math.max(1.5,ch*.084));
  return {rect:[left+insetX,top+insetY,Math.max(2,cw-2*insetX),Math.max(2,ch-2*insetY)],l,r,t,b,rectangular:(r-l)*(b-t)===group.length};
}
export function parseTimes(text,prior){
  // Require exactly two complete 24-hour times. Never invent missing digits.
  const raw=String(text).normalize('NFKC').replace(/\s*([:.])\s*/g,'$1');
  const match=raw.match(/^\s*(\d{1,2}[:.]\d{2})(?:\s*[-–—−]+\s*|\s+)(\d{1,2}[:.]\d{2})\s*$/u);
  if(match){
    const start=clockTime(match[1]),end=clockTime(match[2]);
    if(start && end && start<end)return [start,end];
  }
  // On a small printout the two dots may disappear. Accept only a full
  // digit-for-digit match to the prior definition for this column.
  // A colon can also be read as a dash. Require the range separator
  // and all eight digits even when the internal punctuation is damaged.
  const compact=raw.replace(/\s/gu,'').match(/^(\d{2})[:.−-]?(\d{2})[-–—−](\d{2})[:.−-]?(\d{2})$/u);
  if(compact && prior){
    const start=clockTime(prior.start),end=clockTime(prior.end);
    if(start && end && start<end && compact[1]+compact[2]===start.replace(':','') &&
      compact[3]+compact[4]===end.replace(':',''))return [start,end];
  }
  return ['',''];
}
function headerBand(calib){
  const {source,corners,image,grid}=calib, map=project(corners);
  const vh=Math.min(.55,6.3*(grid.ys[1]-grid.ys[0])/image.height);
  const strip=rectify(source,[map(0,-vh),map(1,-vh),map(1,0),map(0,0)],image.width,600);
  const im=canvasData(strip),scores=[];
  for(let y=0;y<im.height;y++){
    let hits=0,n=0;
    for(let x=3;x<im.width-3;x+=3){
      if(rulePixel(im,x,y,false,6))hits++;
      n++;
    }
    scores.push(hits/Math.max(1,n));
  }
  const lines=[];
  for(let y=0;y<scores.length;y++){
    // Short, blurred numerals can line up across most of a time band.
    if(scores[y]<.67)continue;
    let b=y;
    while(b+1<scores.length&&scores[b+1]>=.67)b++;
    const m=Math.round((b+y)/2);
    if(m>2 && m<im.height*.87)lines.push(m);
    y=b;
  }
  const timeTop=lines.at(-1)??Math.round(strip.height*.42);
  const idTop=lines.at(-2)??Math.max(0,timeTop-Math.round((strip.height-timeTop)*.42));
  return {strip,im,idTop,timeTop};
}
function crop(image,rect){
  const c=makeCanvas(rect[2],rect[3]),ct=c.getContext('2d');ct.drawImage(image,rect[0],rect[1],rect[2],rect[3],0,0,c.width,c.height);return c;
}
async function readHeaders(calib,recognize,notify,{periods,profile}){
  const {grid,image,ids}=calib,{strip,im,idTop,timeTop}=headerBand(calib),factor=strip.width/image.width;
  const out=[];
  let reverseVertical=false;
  for(let i=0;i<ids.length;i++){
    notify('Reading period headers',i+1,ids.length);
    const x=Math.round(grid.xs[i]*factor)+2,w=Math.max(4,Math.round((grid.xs[i+1]-grid.xs[i])*factor)-4);
    const timeRect=[x,timeTop+2,w,Math.max(3,strip.height-timeTop-5)];
    const cell=normalized(im,timeRect,'auto');
    const readTime=(input,mode='6')=>recognize(input,mode,'0123456789:.-– ');
    const prior=periods?.find(p=>String(p.id)===ids[i]);
    // Vertical headings usually share a direction across a sheet. Use the
    // last successful direction first, but still check the other if needed.
    if(cell.turn && reverseVertical)cell.im.pixels.reverse();
    let t=await readTime(cell),[start,end]=parseTimes(t.raw,prior);
    if(!start && cell.turn){
      // Vertical headings can read either up or down the page.
      cell.im.pixels.reverse();
      const opposite=await readTime(cell),times=parseTimes(opposite.raw,prior);
      if(times[0]){t=opposite;[start,end]=times;reverseVertical=!reverseVertical;}
    }
    // A second pass must independently reproduce both prior times. A bad
    // reading alone never authorizes copying last week's bell times.
    if(!start && prior && cell.small && !cell.turn && !cell.multiline){
      const retry=await readTime(adjustInk(cell,true),'7');
      const times=parseTimes(retry.raw,prior);
      if(times[0] && retry.confidence>=60 && times[0]===clockTime(prior.start) && times[1]===clockTime(prior.end)){
        t=retry;[start,end]=times;
      }
    }
    // For other formats the confirmed column labels can be non-numeric.
    const label=profile ? {raw:ids[i]} : await recognize(normalized(im,[x,idTop+2,w,Math.max(3,timeTop-idTop-4)]),'7','0123456789.-');
    const printed=label.raw.replace(/[.\s]+$/,'').replace('.','-');
    const printedId=!profile && /^\d{1,2}(-\d{1,2})?$/.test(printed)?printed:ids[i];
    out.push({id:!profile && printedId==='6-1'?'6':printedId,printedId,raw:label.raw+' | '+t.raw,confidence:t.confidence,
      start,end,thumb:crop(strip,[x,idTop,w,strip.height-idTop])});
  }
  return out;
}
function activity(raw) {
  if(/(?:^|[^\p{L}])(?:meeting|department|хурал|тэнхим)(?!\p{L})/iu.test(raw))return 'Meeting';
  if(/^CT$/i.test(raw))return 'CT';
  if(/^151$/.test(raw))return 'Mentoring';
}
// A source sample is kept with every result. Similar colors remain reviewable.
// No subject name participates in classifying its curriculum.
function category(raw,rgb,reference,mergedRows) {
  const type=activity(raw);
  if(type)return type;
  if(/^ASC\s*\d*$/i.test(raw))return 'ASC';
  if(timetableCode(raw).endsWith('CT'))return 'CT';
  if(mergedRows||!raw)return raw?'Needs verification':'Standard';
  const [r,g,b]=rgb,[rr,rg,rb]=reference;
  const red=(r-g)-(rr-rg),blue=(b-g)-(rb-rg);
  const grade=Number(/^([6-9]|1[012])[ab]/i.exec(raw)?.[1]);
  // Purple club cells and pink Checkpoint cells can have similar saturation.
  if(red>13 && blue>1)return grade>=6&&grade<=8?'Checkpoint':'Needs verification';
  if(red<-3 && blue>0)return grade===9||grade===10?'IGCSE':'Needs verification';
  if(red>4 && blue< -7 && red<26 && blue> -34)return grade===11||grade===12?'AS & A Level':'Needs verification';
  if(Math.abs(red)<7 && Math.abs(blue)<8)return 'Standard';
  return 'Needs verification';
}
function hex(rgb){return '#'+rgb.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');}
async function scanTeachers(calib,recognize,notify){
  const records=[],im=calib.image;
  const validRow=/^[1-9]\d{0,3}$/;
  for(let r=0;r<calib.grid.ys.length-1;r++){
    notify('Reading teacher rows',r+1,calib.grid.ys.length-1);
    const fields=[];
    for(let c=0;c<3;c++){
      const {rect}=bounds([{r,c}],calib.grid);
      const cell=normalized(im,rect);
      let res=await recognize(cell,c && cell.multiline?'6':'7',c===0?'0123456789':'');
      if(c===0 && !cell.blank && !validRow.test(res.raw)){
        const number=await recognize(cell,'6','0123456789');
        if(validRow.test(number.raw) && number.confidence>=35)res=number;
      }
      fields.push(res);
    }
    const [number,name,subject]=fields;
    // Keep unreadable row numbers unset. Position remains independent of the
    // printed ID, so an empty row cannot move all following assignments.
    records.push({row:validRow.test(number.raw)?Number(number.raw):null,position:r+1,
      name:name.raw,subject:subject.raw,raw:fields.map(v=>v.raw).join(' | '),status:'review',
      confidence:Math.min(...fields.map(x=>x.raw?x.confidence:0))});
  }
  return {teachers:records};
}
// Subscript rooms have a different baseline and x-height from the class
// code. Separate them from adjacent full-height glyphs before recognition.
function codeBands(cell) {
  if(cell.blank)return null;
  const im=cell.im,w=im.width,h=im.height;
  const ink=new Uint8Array(w*h);
  for(let i=0;i<ink.length;i++)ink[i]=im.pixels[i]<140?1:0;
  const glyphs=[];
  for(let i=0;i<ink.length;i++){
    if(!ink[i])continue;
    let left=w,right=0,top=h,bottom=0,count=0;
    const stack=[i];ink[i]=0;
    while(stack.length){
      const at=stack.pop(),x=at%w,y=Math.floor(at/w);
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);count++;
      if(x && ink[at-1]){ink[at-1]=0;stack.push(at-1);}
      if(x+1<w && ink[at+1]){ink[at+1]=0;stack.push(at+1);}
      if(ink[at-w]){ink[at-w]=0;stack.push(at-w);}
      if(ink[at+w]){ink[at+w]=0;stack.push(at+w);}
    }
    if(count>6 && bottom-top>3)glyphs.push({left,right,top,bottom});
  }
  const tallest=Math.max(0,...glyphs.map(g=>g.bottom-g.top+1));
  const bands=glyphs.filter(g=>g.bottom-g.top+1>tallest*.26).sort((a,b)=>a.left-b.left);
  if(bands.length<2)return null;
  const top=Math.min(...bands.map(g=>g.top)), bottom=Math.max(...bands.map(g=>g.bottom)), height=bottom-top+1;
  const small=b=>b.top>top+.29*height && b.bottom>top+.67*height;
  let start=bands.findIndex((b,i)=>i>0 && small(b));
  // Adjacent letters and subscripts can touch after camera compression. Find
  // the change in their top outlines when they form one connected component.
  for(let i=0;i<(start<0?bands.length:start);i++){
    const g=bands[i];
    if(g.right-g.left<height*.42 || g.bottom<top+height*.9)continue;
    let lastHigh=g.left;
    for(let x=g.left;x<=g.right;x++)for(let y=g.top;y<top+height*.32;y++){
      if(im.pixels[y*w+x]<115){lastHigh=x;break;}
    }
    const split=lastHigh+2;
    // Don't mistake the sloping right leg of an A for a trailing digit.
    if(split-g.left<height*.20 || g.right-split<height*.32)continue;
    const span={left:split,right:g.right,top:h,bottom:0};
    for(let x=split;x<=g.right;x++)for(let y=g.top;y<=g.bottom;y++){
      if(im.pixels[y*w+x]<120){span.top=Math.min(span.top,y);span.bottom=Math.max(span.bottom,y);}
    }
    if(!small(span))continue;
    bands.splice(i,1,{...g,right:split-1},span);start=i+1;break;
  }
  if(start<1 || start>6 || bands[start].left-bands[0].left<height*.7)return null;
  const cut=bands.findIndex((b,i)=>i>start && !small(b));
  const room=bands.slice(start,cut<0?undefined:cut);
  if(!room.length || room.length>4)return null;
  function piece(parts){
    const x=parts[0].left,y=Math.min(...parts.map(b=>b.top));
    const w=parts.at(-1).right-x+1,height=Math.max(...parts.map(b=>b.bottom))-y+1;
    return {im:scaleCrop(im,[x,y,w,height]),blank:false};
  }
  return {code:piece(bands.slice(0,start)),room:piece(room),tail:cut<0?null:piece(bands.slice(cut))};
}
async function confirmRoom(piece,room,recognize,small){
  // On tiny print reinforce faint strokes. Otherwise try single-line layout.
  const retry=small?await recognize(adjustInk(piece,true),'8','0123456789'):
    await recognize(piece,'7','0123456789');
  return retry.raw===room.raw && retry.confidence>=50;
}
async function customEntry(cell,whole,recognize,profile,lookup){
  const result={...whole,wholeCellText:whole.raw};
  const label=lookup.match(whole.raw);
  if(label)return {...result,raw:label};
  // Retry only a single unresolved label of a length used at this school.
  // Keep the recognizer unrestricted so it can still read arbitrary words.
  if(label===null || !cell.im || !lookup.fits(whole.raw) || activity(whole.raw) ||
    /[,，+&/]/u.test(whole.raw) || parseRaw(whole.raw,profile,lookup).classes.length)return result;
  for(const darken of [false,true]){
    const retry=await recognize(adjustInk(cell,darken),'7');
    const name=lookup.match(retry.raw);
    if(name && retry.confidence>=70)
      return {...result,raw:name,confidence:retry.confidence,method:'class'};
  }
  return result;
}
export async function readEntry(sample,recognize,profile,lookup){
  const {cell}=sample,multi=sample.b-sample.t>1;
  const whole=await recognize(cell,multi||cell.multiline?'6':'7');
  if(profile){
    if(multi || cell.blank || cell.multiline)return {...whole,wholeCellText:whole.raw};
    return customEntry(cell,whole,recognize,profile,lookup??classLookup(profile));
  }
  const code=timetableCode(whole.raw);
  const result={...whole,raw:code||whole.raw,wholeCellText:whole.raw};
  if(multi || cell.blank || cell.multiline || activity(result.raw))return result;
  if(cell.inkHeight<26 && !code && whole.raw.length<=10){
    // Distinguish a subscript from a full-height letter using the ink
    // position. Never guess a digit just because it resembles a letter.
    const pieces=splitLabel(cell,true);
    if(pieces){
      const first=whole.raw.match(/^((?:[6-9]|1[012])[ABАВ])[\s.,]+$/iu);
      const label=first?timetableCode(first[1]):'';
      let prefix=label?whole:await recognize(pieces[0],'7','0123456789ABab/');
      const validPrefix=p=>p.confidence>=60 && /^(?:[6-9]|1[012])(?:A\/?B|[AB])$/.test(timetableCode(p.raw));
      if(!label && !validPrefix(prefix))prefix=await recognize(adjustInk(pieces[0],false),'7','0123456789ABab/');
      if(label || validPrefix(prefix)){
        const room=await recognize(pieces[1],'8','0123456789');
        if(/^\d{2,4}$/.test(room.raw) && room.confidence>=40){
          // A marginal reading must survive a second preprocessing pass.
          if(room.confidence>=55 || await confirmRoom(pieces[1],room,recognize,cell.small)){
            const base=label||timetableCode(prefix.raw);
            return {...result,raw:base+room.raw,confidence:Math.min(prefix.confidence,room.confidence),method:'subscript'};
          }
        }
      }
    }
  }
  const bands=whole.confidence>=80 && /\d{3,4}(CT)?$/.test(code)?null:codeBands(cell);
  if(bands){
    const prefix=await recognize(bands.code,'8','0123456789abAB/ASC');
    if(/^(?:(?:[6-9]|1[012])(?:a\/?b|a|b)|asc)$/i.test(prefix.raw)){
      const suffix=await recognize(bands.room,'8','0123456789nepNEP');
      if(/^(?:[0-9]{1,4}|ne|pe)$/i.test(suffix.raw)){
        const tail=bands.tail?await recognize(bands.tail,'8','CT'):null;
        const split=timetableCode(prefix.raw+suffix.raw+(tail?.raw||''));
        const confidence=Math.min(prefix.confidence,suffix.confidence,tail?.confidence??100);
        if(split && split!==code && confidence>=35 && (!tail||tail.raw==='CT') &&
          (!code || code===timetableCode(prefix.raw) || confidence>whole.confidence)){
          return {...result,raw:split,confidence,method:'subscript'};
        }
      }
    }
  }
  // Keep free-form text (including meetings) bilingual. Only retry compact
  // unreadable labels, never force every cell through a class whitelist.
  if(!code && (!whole.raw || /^[\dАВСТCTABS/\s]{1,10}$/iu.test(whole.raw))){
    // Blurred strokes run together after enlargement. Lighten midtones on
    // tiny labels for a second pass, without making digit substitutions.
    const retry=await recognize(cell.small?adjustInk(cell,false):cell,cell.small?'7':'8','0123456789ABab/');
    const alternate=timetableCode(retry.raw);
    if(alternate && retry.confidence>=35)return {...result,raw:alternate,confidence:retry.confidence,method:'word'};
    // For ambiguous short readings such as BA or 118, require independent
    // recognition of both pieces with the same unrestricted class alphabet.
    if(cell.small && /^(?:[BВ][AАBВ]|(?:[6-9]|1[012])8)$/iu.test(whole.raw)){
      const parts=splitLabel(cell,false);
      if(parts){
        const grade=await recognize(parts[0],'8','0123456789AB');
        if(/^(?:[6-9]|1[012])$/.test(grade.raw) && grade.confidence>=75){
          const letter=await recognize(parts[1],'8','0123456789AB');
          const confidence=Math.min(grade.confidence,letter.confidence);
          if(/^[AB]$/.test(letter.raw) && confidence>=75)
            return {...result,raw:grade.raw+letter.raw,confidence,method:'split'};
        }
      }
    }
  }
  return result;
}
async function scanDay(calib,periods,options,recognize,notify){
  let lastYield=performance.now();
  const {image:im,grid}=calib,rulings=localRulings(im,grid);
  const groups=mergedGroups(im,grid,rulings),samples=[],results=[];
  const lookup=options.profile && classLookup(options.profile);
  // Process a single crop at a time. Keep only readings and color samples
  // until the column reference colors are known.
  for(let i=0;i<groups.length;i++){
    if(performance.now()-lastYield>40){
      await new Promise(resolve=>setTimeout(resolve,0));
      lastYield=performance.now();
    }
    notify('Reading '+dayNames[options.day]+' cells',i+1,groups.length);
    const group=groups[i],s=bounds(group,grid,rulings);
    const vertical=s.b-s.t>1 && s.rect[3]>s.rect[2]*1.28;
    const cell=normalized(im,s.rect,vertical?'vertical':'horizontal');
    const result=await readEntry({...s,cell},recognize,options.profile,lookup);
    const {blank,weak,rgb}=cell;
    samples.push({...s,group,result,blank,weak,rgb});
  }
  const ref=options.profile?null:periods.map((_,c)=>{
    const column=samples.filter(s=>s.l===c && s.r===c+1);
    const pool=column.filter(s=>s.blank);
    return [0,1,2].map(k=>median((pool.length>=3?pool:column).map(s=>s.rgb[k])));
  });
  for(const s of samples){
    const {result}=s,value=result.raw,multi=s.b-s.t>1;
    // NBIS color, club and room codes can mean something else at another school.
    const cat=options.profile?'Standard':category(value,s.rgb,ref[s.l],multi);
    const clear=s.group.length===1 && (!s.l||rulings.vertical[s.t][s.l].present) &&
      (s.r===periods.length||rulings.vertical[s.t][s.r].present) &&
      (!s.t||rulings.horizontal[s.l][s.t].present) &&
      (s.b===options.teachers.length||rulings.horizontal[s.l][s.b].present);
    const unclearGrid=s.group.length===1 && !clear;
    for(const {r,c} of s.group)results.push({row:options.teachers[r].row,period:periods[c].id,raw:value,category:cat,
      status:!value && s.blank && !s.weak && clear?'verified':'review',
      bounds:s.rect,weak:s.weak,confidence:s.blank && !clear?0:result.confidence,wholeCellText:result.wholeCellText,color:hex(s.rgb),
      ...(unclearGrid?{unclearGrid}:{}),
      ...(result.method?{method:result.method}:{}),...(s.group.length===1?{}:{
        merged:{firstRow:options.teachers[s.t].row,lastRow:options.teachers[s.b-1].row,firstPeriod:periods[s.l].id,lastPeriod:periods[s.r-1].id,rectangular:s.rectangular}})});
  }
  return {cells:results,periods};
}
// Only byte-identical crops with identical OCR options can share a reading.
// The small, per-worker cache is discarded with the scan or weekday queue.
export function recognitionCache(maxBytes=2*1024*1024){
  const entries=new Map();
  let used=0;
  return async (bytes,psm,whitelist,read)=>{
    if(bytes.length>maxBytes)return read();
    let hash=0;
    for(let i=0;i<bytes.length;i++)hash=(Math.imul(hash,31)+bytes[i])|0;
    const key=psm+'|'+whitelist+'|'+bytes.length+'|'+hash;
    const hit=entries.get(key);
    if(hit && hit.bytes.every((v,i)=>bytes[i]===v))return hit.value;
    const value=await read();
    if(hit || !bytes.length)return value;
    while(entries.size>=128 || used+bytes.length>maxBytes){
      const oldest=entries.keys().next().value;
      used-=entries.get(oldest).bytes.length;
      entries.delete(oldest);
    }
    entries.set(key,{bytes:bytes.slice(),value});
    used+=bytes.length;
    return value;
  };
}

// Weekday queues are serial. Release the model even if the next crop,
// confirmation or storage write fails.
export async function withWeekdayScanner(run){
  const batch={};
  try{return await run((file,options)=>scanPhoto(file,options,batch));}
  finally{await batch.worker?.terminate();}
}
async function startWorker(languages,session){
  const {default:T}=await import('./ocr/tesseract.esm.min.js');
  if(!session.progress)throw aborted();
  return T.createWorker(languages,1,{
    workerPath:new URL('./scanner-worker.js',import.meta.url).href,
    corePath:OCR_BASE+'tesseract-core-lstm.wasm.js',langPath:OCR_BASE,
    workerBlobURL:false,cacheMethod:'none',
    logger:()=>session.progress?.(),errorHandler:e=>session.error?.(e)
  });
}
export async function scanPhoto(file,options,batch){
  const {kind,teachers,day,mount,onProgress,signal}=options;
  if(!mount || !['teachers','day'].includes(kind))throw Error('Choose a scan stage and a visible review area.');
  if(kind==='day' && (!Number.isInteger(day)||day<0||day>6||options.profile&&!options.profile.weekdays.includes(day)||
    !Array.isArray(teachers)||!teachers.length||teachers.length>180||
    teachers.some(t=>!Number.isInteger(t?.row)||t.row<1||typeof t.name!=='string'||!t.name.trim()||
      typeof t.subject!=='string'||!t.subject.trim())||
    new Set(teachers.map(t=>Number(t.row))).size!==teachers.length))throw Error('Confirm this timetable’s numbered teacher rows before scanning a weekday.');
  if(signal?.aborted)throw aborted();
  attachStyle();onProgress?.(scanText('Opening photograph'));
  let original=await readPhoto(file,signal);
  await options.onDecoded?.();
  const calib=await calibrate(original,{...options,language:batch?.language});
  original=null;
  const local=new AbortController(),stop=()=>local.abort();
  const opts={...options,signal:local.signal};
  if(signal?.aborted)throw aborted();
  signal?.addEventListener('abort',stop,{once:true});
  const geometry={turns:calib.turns,corners:calib.corners,sourceWidth:calib.source.width,sourceHeight:calib.source.height,
    rectifiedWidth:calib.image.width,rectifiedHeight:calib.image.height,
    columnBoundaries:calib.grid.xs,rowBoundaries:calib.grid.ys};
  const session=batch||{};
  let worker,calls=0,requested=0;
  let finished=false,timer,rejectFailure;
  const fail=new Promise((_,reject)=>{rejectFailure=reject;});
  const onStop=()=>rejectFailure(aborted());
  local.signal.addEventListener('abort',onStop,{once:true});
  function timeout(){
    clearTimeout(timer);
    timer=setTimeout(()=>rejectFailure(Error(scanText('Local OCR stopped responding. Try a sharper or smaller photograph.'))),95000);
  }
  function failure(cause){
    const message=worker?'Local OCR failed. Try again with a clearer crop.':
      'The scanner could not start. Reconnect and save the scanner for offline use, then try again.';
    return Error(scanText(message),{cause});
  }
  let message,progress;
  function panel(){
    const sec=frame(mount,'Reading photograph');
    message=el('p','Loading local OCR',{role:'status'});progress=el('progress',null,{class:'scan-progress',max:1});
    const cancel=el('button','Cancel scan',{type:'button'});cancel.addEventListener('click',stop);
    sec.append(message,progress,cancel);
  }
  let lastUpdate=0;
  function notify(label,i,n){
    if(local.signal.aborted||finished)throw aborted();
    const now=performance.now();
    if(i!==1 && i!==n && now-lastUpdate<60)return;
    lastUpdate=now;
    message.textContent=scanText(label)+' · '+i+' / '+n;
    progress.value=i/n;
    onProgress?.(message.textContent);
  }
  const task=async()=>{
    panel();timeout();
    session.progress=timeout;
    session.error=e=>rejectFailure(failure(e));
    try{
      const language=calib.languages.length===1?calib.languages[0]:'both';
      if(session.worker && language!==session.language){
        await session.worker.terminate();
        session.worker=null;
      }
      if(!session.worker)session.cache=recognitionCache();
      session.language=language;
      worker=session.worker??await startWorker(calib.languages,session);
      session.worker=null;
    }catch(e){throw local.signal.aborted?aborted():failure(e);}
    if(finished||local.signal.aborted){await worker.terminate();throw aborted();}
    async function recognize(cell,psm,whitelist=''){
      if(local.signal.aborted||finished)throw aborted();
      if(cell.blank)return {raw:'',confidence:cell.weak?0:100};
      timeout();
      // Per-job parameters are restored by Tesseract after recognition. A
      // numeric whitelist must never leak into a name or a Mongolian subject.
      const params={tessedit_pageseg_mode:psm,user_defined_dpi:'300',tessedit_char_whitelist:whitelist};
      requested++;
      return session.cache(cell.im.bytes,psm,whitelist,async()=>{
        calls++;
        try{
          const {data}=await worker.recognize(cell.im.bytes,params,{text:true});
          const confidence=Number.isFinite(data.confidence)?Math.max(0,Math.min(100,Math.round(data.confidence))):0;
          return {raw:cleanText(data.text),confidence};
        }catch(e){throw local.signal.aborted?aborted():failure(e);}
      });
    }
    let result;
    if(kind==='teachers'){
      calib.source=null;
      result=await scanTeachers(calib,recognize,notify);
    }
    else{
      const headers=await readHeaders(calib,recognize,notify,options);
      calib.source=null;
      clearTimeout(timer);
      const periods=await reviewHeaders(headers,opts);
      panel();timeout();
      result=await scanDay(calib,periods,options,recognize,notify);
    }
    return {...result,geometry,recognitions:calls,reused:requested-calls};
  };
  try{
    const result=await Promise.race([task(),fail]);
    // Only a successful scan can return a healthy worker to the queue.
    if(batch){batch.worker=worker;worker=null;}
    return result;
  }finally{
    finished=true;clearTimeout(timer);
    session.progress=session.error=null;
    signal?.removeEventListener('abort',stop);
    local.signal.removeEventListener('abort',onStop);
    if(worker)await worker.terminate();
  }
}
