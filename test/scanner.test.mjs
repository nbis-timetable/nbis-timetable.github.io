import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRaw,timetableCode} from '../docs/model.js';
import {checkPhotoFile,parseTimes,readEntry,scanPhoto,recognitionCache} from '../docs/scanner.js';
import {normalized,scaleCrop,photoDimensions,adjustInk} from '../docs/scanner-image.js';
import {detectGrid,localRulings,mergedGroups,project,suggestCorners} from '../docs/scanner-geometry.js';

function image(width,height,at) {
  const data=new Uint8ClampedArray(4*width*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const value=at(x,y);
    data.set(Array.isArray(value)?[...value,255]:[value,value,value,255],4*(y*width+x));
  }
  return {width,height,data};
}
const prepare=im=>normalized(im,[0,0,im.width,im.height]);

test('mixed alphabets and subscript numbers are resolved only in complete codes',()=>{
  assert.equal(timetableCode(' ９А\u200b '),'9A');
  assert.equal(timetableCode('10 А⁄В ₃₀₂ СТ'),'10A/B302CT');
  assert.deepEqual(parseRaw('10 АВ 302 CТ'),{classes:['10A','10B'],room:'302',ct:true});
  assert.equal(parseRaw('АSС 12').room,'12');
  assert.equal(parseRaw('8В ПЕ').room,'ПЕ');
  for(const raw of ['Хими','Түүх','Tutor А','9A, 10B','9А12345','9A?','13А','9ВO1','9A meeting']){
    assert.equal(timetableCode(raw),'');
    assert.deepEqual(parseRaw(raw).classes,[]);
  }
});

test('header parsing preserves complete times and rejects ambiguity, truncation and bad order',()=>{
  const times=['08:45','09:25'],prior={start:times[0],end:times[1]};
  for(const raw of ['8 : 45 – 09.25','０８：４５－０９：２５','08:45\n09:25','8.45—9:25']){
    assert.deepEqual(parseTimes(raw),times);
  }
  for(const raw of ['08 45 - 09 25','0845-0925']){
    assert.deepEqual(parseTimes(raw),['','']);
    assert.deepEqual(parseTimes(raw,prior),times);
    assert.deepEqual(parseTimes(raw,{start:'8.45',end:'9.25'}),times);
  }
  assert.deepEqual(parseTimes('09:00 - 09:40',prior),['09:00','09:40']);
  for(const raw of ['08:45','08:45-08:40','24:00-25:00','8:60 - 09:25','08:45 - 08:45',
    '08:45-09:25-10:10','08:45 - 9:2','08:45-0926','0845-0926','2025-2026','']){
    assert.deepEqual(parseTimes(raw,prior),['','']);
  }
});

test('size, signatures and cancellation are checked before accessing the decoder or OCR',async()=>{
  for(const [type,bytes] of [['image/jpeg',[255,216,255]],['image/png',[137,80,78,71,13,10,26,10]],
    ['image/webp',[82,73,70,70,0,0,0,0,87,69,66,80]]]){
    await checkPhotoFile(new Blob([new Uint8Array(bytes)],{type}));
  }
  await assert.rejects(checkPhotoFile(new Blob(['not PNG'],{type:'image/png'})),/valid PNG/);
  await assert.rejects(checkPhotoFile(new Blob([])),/16 MiB/);
  await assert.rejects(checkPhotoFile({size:16*1024**2+1}),/16 MiB/);
  await assert.rejects(scanPhoto(null,{mount:{},kind:'teachers',signal:AbortSignal.abort()}),{name:'AbortError'});
  const teacher={row:1,name:'Tutor',subject:'History'};
  for(const teachers of [[],[teacher,teacher],[{...teacher,row:-1}],[{...teacher,name:'  '}],
    [null],[{...teacher,name:42}],[{...teacher,subject:{}}]]){
    await assert.rejects(scanPhoto(null,{mount:{},kind:'day',day:0,teachers}),/numbered teacher rows/);
  }
});

test('a split room needs reliable evidence and keeps the original whole-cell reading',async()=>{
  // Two separated blocks at different baselines exercise the real splitter.
  const cell=prepare(image(200,80,(x,y)=>
    x>=35&&x<95&&y>=12&&y<56 || x>=112&&x<150&&y>=36&&y<65 ? 30:245));
  const sample={cell,t:0,b:1};
  async function read(raw,confidence) {
    const parts=[{raw,confidence:75},{raw:'10A',confidence:94},{raw:'302',confidence}];
    const result=await readEntry(sample,async()=>parts.shift());
    assert.equal(parts.length,0);
    assert.equal(result.wholeCellText,raw);
    return result;
  }
  assert.equal((await read('10A ..',23)).raw,'10A ..');
  assert.equal((await read('10A301',65)).raw,'10A301');
  const result=await read('10A ..',82);
  assert.equal(result.raw,'10A302');
  assert.equal(result.method,'subscript');
  assert.equal(result.confidence,82);
});

test('recognition leaves activities and multiline entries out of class-only retries',async()=>{
  for(const raw of ['151','CT','Хурал','Department meeting','Biology']){
    let calls=0;
    const cell={multiline:raw==='Biology'};
    const result=await readEntry({cell,t:0,b:1},async()=>{
      calls++;
      return {raw,confidence:55};
    });
    assert.equal(calls,1);
    assert.equal(result.raw,raw);
  }
});

test('a compact code retry must be confident and parse as a complete lesson',async()=>{
  const cell=prepare(image(100,54,(x,y)=>x>30&&x<70&&y>=12&&y<=40?30:245));
  for(const [raw,confidence,expected] of [['7A',90,'7A'],['7A',15,'ТА'],['17A',90,'ТА']]){
    const passes=[{raw:'ТА',confidence:80},{raw,confidence}];
    const result=await readEntry({cell,t:0,b:1},async()=>passes.shift());
    assert.equal(passes.length,0);
    assert.equal(result.raw,expected);
    assert.equal(result.wholeCellText,'ТА');
  }
});

test('faint strokes survive lighting gradients, color tints and isolated specks',()=>{
  const im=image(140,50,(x,y)=>{
    const background=150+x*.6+y*.3;
    const ink=x>=54 && x<70 && y>=12 && y<39;
    const value=background-(ink?34:0)+((13*x+y)%5)-2;
    return x===9 && y===6?0:[value+7,value,value+3];
  });
  const source=im.data.slice();
  const cell=prepare(im);
  assert.equal(cell.blank,false);
  assert.deepEqual(im.data,source);
  assert.ok(cell.im.width<60,'the outlier must not inflate the crop');
  assert.ok(cell.rgb[0]>cell.rgb[1]);
  assert.equal(Math.min(...cell.im.pixels),0);
  assert.equal(cell.im.pixels[0],255);
  const {width,height,bytes,pixels}=cell.im;
  assert.equal(new TextDecoder().decode(bytes.subarray(0,bytes.length-pixels.length)),'P5\n'+width+' '+height+'\n255\n');
  assert.equal(pixels.length,width*height);
});

test('empty cells skip recognition, while dark or ambiguous marks still need review',()=>{
  const ruled=image(100,38,(x,y)=>x<2||y===36?20:245);
  const blank=prepare(ruled);
  assert.equal(blank.blank,true);
  assert.equal(blank.weak,false);
  assert.equal(blank.im,undefined);
  assert.equal(prepare(image(100,38,()=>50)).weak,true);
  const speck=prepare(image(100,38,(x,y)=>x===30 && (y===12||y===13)?45:245));
  assert.ok(speck.blank && speck.weak);
  const faint=prepare(image(100,38,(x,y)=>x>45&&x<57&&y>10&&y<24?235:245));
  assert.ok(faint.weak);
});

test('light type on dark paper and long vertical labels are readable without rotating normal headers',()=>{
  const horiz=image(120,40,(x,y)=>x>14&&x<106&&y>12&&y<25?225:36);
  const vert=image(40,120,(x,y)=>y>14&&y<106&&x>12&&x<25?30:225);
  const a=normalized(horiz,[0,0,120,40],'auto'),b=normalized(vert,[0,0,40,120],'auto');
  assert.equal(a.turn,false);
  assert.equal(b.turn,true);
  assert.equal(a.im.width,b.im.width);
  assert.equal(a.im.height,b.im.height);
  assert.ok(a.im.width>a.im.height);
  assert.ok(a.im.pixels.some(v=>v===0));
});

test('a central line gap requests block recognition but detached accents do not',()=>{
  for(const border of [0,2]){
    const lines=prepare(image(120,70,(x,y)=>x<border || x>=20&&x<=100&&
      (y>=8&&y<30||y>=40&&y<62)?20:255));
    assert.equal(lines.multiline,true);
  }
  const accent=prepare(image(120,70,(x,y)=>x>=20&&x<=100&&
    (y>=8&&y<11||y>=15&&y<62)?20:255));
  assert.equal(accent.multiline,false);
});

test('resampling is bounded even for very tall or wide merged cells',()=>{
  for(const [width,height] of [[1700,1],[1,2400],[1300,1900]]){
    const image={width,pixels:new Uint8Array(width*height)};
    const scaled=scaleCrop(image,[0,0,width,height]);
    assert.ok(scaled.width<=1020 && scaled.height<=620);
    assert.equal(scaled.pixels[10*scaled.width+10],0);
  }
});

test('a sloped photo maps each selected corner to the corresponding grid corner',()=>{
  const points=[{x:25,y:10},{x:157,y:24},{x:144,y:171},{x:15,y:161}];
  const map=project(points);
  [[0,0],[1,0],[1,1],[0,1]].forEach(([x,y],i)=>{
    const point=map(x,y);
    assert.ok(Math.hypot(point.x-points[i].x,point.y-points[i].y)<1e-7);
  });
  assert.throws(()=>project(Array(4).fill({x:0,y:0})),/distinct corners/);
});

test('short sheets use the regular body rows, excluding the differently sized heading',()=>{
  const sheet=image(241,171,(x,y)=>{
    const onColumn=[12,40,122,228].includes(x) && y>=15&&y<=157;
    const onRow=[15,37,67,97,127,157].includes(y) && x>=12&&x<=228;
    return onColumn||onRow?185:240;
  });
  assert.deepEqual(suggestCorners(sheet,'teachers',3),
    [{x:12,y:37},{x:228,y:37},{x:228,y:157},{x:12,y:157}]);
});

test('skewed weekday corners follow the tilted rules and exclude the heading',()=>{
  for(const slope of [-.14,.06]){
    const xs=[60,140,220,300,380],ys=[30,70,120,170,220,270];
    const tilted=image(440,320,(x,y)=>{
      const u=x+slope*(y-160),v=y-slope*(x-220);
      const col=xs.some(a=>Math.abs(a-u)<1.2)&&v>30&&v<270;
      const row=ys.some(b=>Math.abs(b-v)<1.2)&&u>60&&u<380;
      return col||row?80:246;
    });
    const corners=suggestCorners(tilted,'day',4,4);
    for(const [i,[a,b]] of [[60,70],[380,70],[380,270],[60,270]].entries()){
      const {x,y}=corners[i];
      assert.ok(Math.abs(x+slope*(y-160)-a)<3);
      assert.ok(Math.abs(y-slope*(x-220)-b)<3);
    }
  }
});

const grid={xs:[0,64,128,192],ys:[0,28,56,84]};
function gridPhoto(missing) {
  return image(193,85,(x,y)=>{
    const paper=115+x*.55;
    const line=grid.xs.includes(x)||grid.ys.includes(y);
    return line && !missing(x,y)?paper-35:paper;
  });
}
function groups(im) {
  return mergedGroups(im,grid,localRulings(im,grid));
}
test('faint grid lines in shadow remain distinct, including across empty cells',()=>{
  const sheet=gridPhoto(()=>false);
  assert.deepEqual(detectGrid(sheet,'day',3,3),grid);
  assert.equal(groups(sheet).length,9);
});
test('a supported gap can merge cells without joining unruled, partial or L-shaped regions',()=>{
  const pair=groups(gridPhoto((x,y)=>x===64 && y>0 && y<28));
  assert.deepEqual(pair[0],[{r:0,c:0},{r:0,c:1}]);
  assert.equal(pair.length,8);
  assert.equal(groups(gridPhoto((x,y)=>x===64 && y>0 && y<17)).length,9);
  assert.equal(groups(gridPhoto(()=>true)).length,9);
  const bent=groups(gridPhoto((x,y)=>x===64 && y<28 || y===28 && x<64));
  assert.equal(bent.length,9);
});

test('large PNG, JPEG and WebP dimensions are rejected before browser decoding',async()=>{
  const png=new Uint8Array(32);
  png.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  const dims=new DataView(png.buffer);
  dims.setUint32(16,8000);dims.setUint32(20,4000);
  assert.deepEqual(photoDimensions(png,'image/png'),[8000,4000]);
  await checkPhotoFile(new Blob([png],{type:'image/png'}));
  dims.setUint32(20,4001);
  const jpeg=Uint8Array.from([255,216,255,225,0,6,255,192,1,0,255,255,194,0,17,8,16,0,32,0]);
  assert.deepEqual(photoDimensions(jpeg,'image/jpeg'),[8192,4096]);
  assert.equal(photoDimensions(jpeg.slice(0,17),'image/jpeg'),undefined);
  const webp=type=>{
    const bytes=new Uint8Array(32);
    bytes.set(new TextEncoder().encode('RIFF....WEBP'+type));
    return bytes;
  };
  const extended=webp('VP8X'),lossy=webp('VP8 '),lossless=webp('VP8L');
  extended.set([255,31,0,255,15,0],24);
  lossy.set([157,1,42,0,32,0,16],23);
  lossless[20]=47;
  new DataView(lossless.buffer).setUint32(21,8191+4095*16384,true);
  for(const bytes of [extended,lossy,lossless]){
    assert.deepEqual(photoDimensions(bytes,'image/webp'),[8192,4096]);
    await assert.rejects(checkPhotoFile(new Blob([bytes],{type:'image/webp'})),/32 megapixels/);
  }
  for(const [type,data] of [['image/png',png],['image/jpeg',jpeg]])
    await assert.rejects(checkPhotoFile(new Blob([data],{type})),/32 megapixels/);
});

test('only identical crops and options share a worker result, even on a hash collision',async()=>{
  const memo=recognitionCache(6);
  let calls=0;
  const read=(data,mode='7',list='')=>memo(Uint8Array.from(data),mode,list,async()=>++calls);
  assert.equal(await read([0,31]),1);
  assert.equal(await read([0,31]),1);
  assert.equal(await read([1,0]),2);
  assert.equal(await read([0,31],'8'),3);
  assert.equal(await read([0,31],'7','012'),4);
  assert.equal(await read([0,31],'7','012'),4);
  assert.equal(await read([0,32]),5);
  assert.equal(await read([0,31]),6,'oldest reading must be evicted');
  for(const n of [7,8])assert.equal(await read(Array(7).fill(1)),n);
  await assert.rejects(memo(Uint8Array.of(4),'7','',async()=>{throw Error('failed')}),/failed/);
  assert.equal(await read([4]),9);
});

test('tiny ambiguous codes need independent evidence and leave the source pixels untouched',async()=>{
  const cell=prepare(image(80,30,(x,y)=>y>=8 && y<20 &&
    (x>=20&&x<28 || x>=32&&x<42)?30:240));
  assert.equal(cell.small,true);
  const original=cell.im.bytes.slice();
  const darker=adjustInk(cell,true);
  assert.notDeepEqual(darker.im.pixels,cell.im.pixels);
  for(const [letter,confidence,expected] of [['A',90,'8A'],['B',20,'BA'],['8',95,'BA']]){
    const parts=[{raw:'BA',confidence:96},{raw:'BA',confidence:94},{raw:'8',confidence:91},{raw:letter,confidence}];
    const reading=await readEntry({cell,t:0,b:1},async()=>parts.shift());
    assert.equal(reading.wholeCellText,'BA');
    assert.equal(reading.raw,expected);
    assert.deepEqual(cell.im.bytes,original);
  }
});

test('a damaged time separator needs all eight digits and the same prior times',()=>{
  const prior={start:'10:20',end:'11:00'};
  for(const raw of ['10-20 - 11:00','10:20 – 11-00','10-20-11-00']){
    assert.deepEqual(parseTimes(raw,prior),['10:20','11:00']);
    assert.deepEqual(parseTimes(raw),['','']);
  }
  for(const raw of ['10-20 - 11:01','1-020 - 11:00','10-2011-00','10-20 - 1:00'])
    assert.deepEqual(parseTimes(raw,prior),['','']);
});

test('single-pixel line remnants skip OCR but never count as certain blanks',()=>{
  for(const vertical of [true,false]){
    const cell=prepare(image(120,40,(x,y)=>(vertical?x===44:y===22)?30:245));
    assert.equal(cell.blank,true);
    assert.equal(cell.weak,true);
    assert.equal(cell.im,undefined);
  }
});

test('a marginal tiny room requires a matching second reading',async()=>{
  const cell=prepare(image(85,32,(x,y)=>
    x>=14 && x<39 && y>=8 && y<21 || x>=49 && x<66 && y>=15 && y<24 ? 18:245));
  assert.equal(cell.small,true);
  const raw='10A ...';
  for(const [second,confidence,expected] of [['302',58,'10A302'],['102',90,raw],['302',41,raw]]){
    const reads=[{raw,confidence:62},{raw:'302',confidence:48},{raw:second,confidence}];
    const result=await readEntry({cell,t:0,b:1},async()=>reads.shift()??{raw:'',confidence:0});
    assert.equal(result.raw,expected);
    assert.equal(result.wholeCellText,raw);
    assert.equal(reads.length,0);
  }
});

test('unrestricted custom retries need strong evidence from the current school',async()=>{
  const profile={classes:['7C','12B','Бүлэг А','Year 2','Math']};
  const cell=prepare(image(70,28,(x,y)=>x>18&&x<51&&y>7&&y<21?35:245));
  async function read(raw,retries=[],input=cell){
    const passes=[{raw,confidence:89},...retries.map(([raw,confidence])=>({raw,confidence}))];
    const result=await readEntry({cell:input,t:0,b:1},async(_cell,_mode,whitelist)=>{
      assert.equal(whitelist,undefined);
      assert.ok(passes.length,'unexpected retry');
      return passes.shift();
    },profile);
    assert.equal(passes.length,0);
    assert.equal(result.wholeCellText,raw);
    return result;
  }
  assert.equal((await read('7С')).raw,'7C'); // Cyrillic С
  assert.equal((await read('БүлэгA')).raw,'Бүлэг А');
  assert.equal((await read('128',[['12B',89]])).method,'class');
  assert.equal((await read('Bynar A',[['БүлэгА',45],['Бүлэг А',85]])).raw,'Бүлэг А');
  assert.equal((await read('128',[['12B',30],['12A',96]])).raw,'128');
  assert.equal((await read('12B')).raw,'12B');
  assert.equal((await read('7C/12B')).raw,'7C/12B');
  assert.equal((await read('128',[],{...cell,multiline:true})).raw,'128');
  assert.equal((await read('Meeting')).raw,'Meeting');
});
