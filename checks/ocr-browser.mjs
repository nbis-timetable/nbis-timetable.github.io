// Real, on-device OCR using only the fictional practice data. --benchmark adds
// synthetic sheets and reports errors before any manual header corrections.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {readFile} from 'node:fs/promises';

const {version} = JSON.parse(await readFile('docs/examples/Classframe-demo.json', 'utf8'));
const benchmark = process.argv.includes('--benchmark');
const reports = [];
const periods = version.days[0].periods;
const rosterCorners = [[56,185],[1144,185],[1144,593],[56,593]];
const samples = [
  ['9A', '9B', '', '10AB'],
  ['6B', '8A', '12B', ''],
  ['10A302', '', '9B217', '11A105'],
  ['', '7A', '11B', '9A/B'],
  ['12A', '10B', '', '8B'],
  ['9B', '11ACT', '9A', '']
];

// Executed in the browser. The shaded version has a left-to-right lighting
// gradient, deterministic sensor noise and JPEG compression.
function sheet({samples,periods,variant,scale}) {
  const canvas = document.createElement('canvas');
  canvas.width = 880;
  canvas.height = 676;
  const ctx = canvas.getContext('2d');
  const shaded = variant === 'shaded' || variant === 'reverse';
  const faded = variant === 'faded';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0,0,880,676);
  ctx.fillStyle = faded ? '#b5b5b5' : '#333';
  const top = shaded ? 24 : 115, middle = shaded ? 70 : 158;
  for (const y of [top,middle,240,306,372,438,504,570,636]) ctx.fillRect(39,y-1,802,2);
  for (let x=40;x<=840;x+=200) ctx.fillRect(x-1,top,2,637-top);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = faded ? '#d0d0d0' : '#222';
  periods.forEach(({id,start,end}, col) => {
    const x = 140+col*200;
    ctx.font = 'bold 23px sans-serif';
    ctx.fillText(id,x,(top+middle)/2);
    ctx.save();
    ctx.translate(x,(middle+240)/2);
    if (shaded) ctx.rotate((variant==='reverse'?1:-1)*Math.PI/2);
    ctx.font = '20px sans-serif';
    ctx.fillText(start+' - '+end,0,0);
    ctx.restore();
    samples.forEach((row,i) => {
      const y = 273+i*66;
      ctx.font = ['bold 30px sans-serif','30px serif','bold 28px sans-serif'][i%3];
      if (i === 2 && row[col] && !variant.startsWith('custom')) {
        ctx.fillText(row[col].slice(0,-3),x-17,y);
        ctx.font = '17px sans-serif';
        ctx.fillText(row[col].slice(-3),x+30,y+10);
      } else ctx.fillText(row[col],x,y);
    });
  });
  if (shaded || variant==='inverted') {
    let state = 37;
    const pixels = ctx.getImageData(0,0,880,676);
    for (let i=0;i<pixels.data.length;i+=4) {
      state = (Math.imul(state,1664525)+1013904223) >>> 0;
      const multiplier = .48+.52*(i/4%880)/880;
      const v = shaded ? pixels.data[i]*multiplier + 16*(state/2**32-.5) : 255-pixels.data[i];
      pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = v;
    }
    ctx.putImageData(pixels,0,0);
  }
  if (scale===1) return canvas.toDataURL(shaded?'image/jpeg':'image/png',.78);
  const scaled = document.createElement('canvas');
  scaled.width = canvas.width*scale;
  scaled.height = canvas.height*scale;
  const small = scaled.getContext('2d');
  small.imageSmoothingQuality = 'high';
  small.drawImage(canvas,0,0,scaled.width,scaled.height);
  return scaled.toDataURL('image/jpeg',.78);
}

async function openPhoto(page, photo, roster, rows, cancel=false,profile) {
  await page.evaluate(async ({photo,roster,periods,rows,cancel,profile}) => {
    const {scanPhoto} = await import('./scanner.js');
    const blob = await (await fetch(photo)).blob();
    const mount = document.createElement('div');
    document.body.replaceChildren(mount);
    const teachers = Array.from({length:rows},(_,i)=>({row:i+1,name:'Tutor '+i,subject:'Art'}));
    const controller = new AbortController();
    const onProgress = label => {
      if (cancel && label.startsWith('Reading teacher rows')) controller.abort();
    };
    window.reading = scanPhoto(new File([blob],'fixture',{type:blob.type}),
      {kind:roster?'teachers':'day',day:profile?.weekdays[0]??0,teachers,periods,profile,mount,signal:controller.signal,onProgress});
    // An expected failure may arrive before Playwright has finished clicking.
    window.reading.catch(()=>{});
  }, {photo,roster,periods:profile?.periods??periods,rows,cancel,profile});
  await page.getByRole('button',{name:'Check grid',exact:true}).waitFor();
}

async function scan(page, name, photo, expected, corners, profile) {
  const columns=profile?.periods??periods;
  const roster = name === 'roster';
  const started = performance.now();
  await openPhoto(page,photo,roster,expected.length,false,profile);
  const button = name => page.getByRole('button',{name,exact:true});
  // Score automatic placement separately. Use known bounds to compare the
  // recognition step across revisions, even if the initial suggestion missed.
  const error = await page.evaluate(({corners,benchmark}) => {
    const [select] = document.querySelectorAll('select');
    const [x,y] = document.querySelectorAll('input');
    const canvas = document.querySelector('canvas');
    const predicted = [...document.querySelectorAll('circle')];
    return Math.max(...corners.map(([a,b],i) => {
      const {cx,cy} = predicted[i];
      const delta = Math.hypot(cx.baseVal.value-a,cy.baseVal.value-b);
      if (benchmark) {
        select.value = i;
        x.value = 100*a/canvas.width;
        y.value = 100*b/canvas.height;
        y.dispatchEvent(new Event('change'));
      }
      return delta;
    }));
  }, {corners,benchmark});
  await button('Check grid').click();
  await button('Read selected cells').waitFor();
  if (roster) assert.equal(await page.getByLabel('Teacher rows').inputValue(), String(expected.length));
  await button('Read selected cells').click();
  let times = 0;
  if (!roster) {
    await button('Confirm period times').waitFor();
    times = await page.evaluate(({periods,benchmark}) => {
      const fields = [...document.querySelectorAll('input')];
      let correct = 0;
      for (const [i,p] of periods.entries()) {
        const truth = [p.id,p.start,p.end];
        if (truth.every((v,j)=>fields[i*3+j].value===v)) correct++;
        if (benchmark) truth.forEach((v,j)=>fields[i*3+j].value=v);
      }
      return correct;
    }, {periods:columns,benchmark});
    if (!benchmark) assert.equal(times,periods.length,'Incorrect period ID or time range');
    await button('Confirm period times').click();
  }
  const result = await page.evaluate(()=>window.reading);
  const elapsed = Math.round(performance.now()-started);
  const mismatches = [];
  let filled=0, blanks=0, falseBlanks=0, correct=0, empty=0;
  if (roster) {
    assert.equal(result.teachers.length,expected.length);
    expected.forEach((t,i)=>{
      const r = result.teachers[i];
      assert.equal(r.status,'review');
      for (const key of ['row','name','subject']) {
        filled++;
        if (t[key]===r[key]) correct++;
        else mismatches.push([t[key],r[key]]);
      }
    });
  } else {
    assert.equal(result.cells.length,expected.length*columns.length);
    expected.forEach((row,i)=>row.forEach((value,j)=>{
      const c = result.cells.find(c=>c.row===i+1 && c.period===columns[j].id);
      assert.ok(c);
      if (c.raw) assert.equal(c.status,'review');
      if (value) {
        filled++;
        if (c.status==='verified') falseBlanks++;
        if (c.raw.toUpperCase().replace(/\s+/gu,'')===value.toUpperCase().replace(/\s+/gu,'')) correct++;
        else mismatches.push([value,c.raw]);
      } else {
        blanks++;
        if (!c.raw) empty++;
        else mismatches.push([value,c.raw]);
      }
    }));
  }
  // Reading the letters and assigning the intended class are distinct. Score
  // assignment with the model actually served by the checkout under test.
  let assigned=0,wrongClass=0;
  if(profile){
    const matches=await page.evaluate(async ({profile,cells})=>{
      const {parseRaw}=await import('./model.js');
      return cells.map(c=>parseRaw(c.raw,profile).classes);
    },{profile,cells:result.cells});
    result.cells.forEach((c,i)=>{
      const label=expected[c.row-1][columns.findIndex(p=>p.id===c.period)];
      if(matches[i].length===1 && matches[i][0]===label)assigned++;
      else if(matches[i].length)wrongClass++;
    });
  }
  const report = {name,customLabels:profile?filled:0,assigned,wrongClass,correct,filled,empty,blanks,falseBlanks,times,cornerError:Math.round(error),
    calls:result.recognitions,reused:result.reused,ms:elapsed};
  reports.push(report);
  console.log(JSON.stringify(report));
  if (mismatches.length) console.log('Expected and read',mismatches);
  if (!benchmark) {
    assert.deepEqual(mismatches,[]);
    assert.equal(falseBlanks,0);
    assert.ok(error<5,'Crop suggestion is off by five or more pixels');
    assert.ok(result.recognitions>0);
  }
}

function printSummary() {
  const [roster,...days] = reports;
  const total = key => reports.reduce((sum,row)=>sum+row[key],0);
  const lessons = key => days.reduce((sum,row)=>sum+row[key],0);
  console.log(JSON.stringify({summary:{
    sheets:reports.length,roster:[roster.correct,roster.filled],
    codes:[lessons('correct'),lessons('filled')],empty:[total('empty'),total('blanks')],
    assigned:[total('assigned'),total('customLabels')],wrongClass:total('wrongClass'),
    falseBlanks:total('falseBlanks'),headers:[total('times'),days.length*periods.length],
    maxCornerError:Math.max(...reports.map(row=>row.cornerError)),
    calls:reports.every(row=>Number.isInteger(row.calls))?total('calls'):undefined,
    reused:reports.every(row=>Number.isInteger(row.reused))?total('reused'):undefined,
    ms:total('ms')
  }}));
}

async function checkRecovery(browser, url, errors) {
  // Bypass the scanner cache to exercise real model-load failures.
  const page = await browser.newPage({serviceWorkers:'block'});
  page.on('pageerror', e=>errors.push(e.message));
  await page.goto(url);
  await page.getByRole('heading',{name:'Class 9A timetable'}).waitFor();
  const model = '**/ocr/mon.traineddata.gz';
  await page.route(model,route=>route.abort('failed'));
  for (const cancel of [true,false]) {
    await openPhoto(page,version.teacherSource,true,version.teachers.length,cancel);
    await page.getByRole('button',{name:'Check grid'}).click();
    // English-only startup must work even while the other model is missing.
    if (cancel) await page.getByLabel('Text language').selectOption('eng');
    const closed = page.waitForEvent('worker').then(worker=>worker.waitForEvent('close'));
    await page.getByRole('button',{name:'Read selected cells'}).click();
    await assert.rejects(page.evaluate(()=>window.reading),cancel?/Scan cancelled/:/could not start/);
    await closed;
    assert.equal(page.workers().length,0);
  }
  await page.unroute(model);
  await scan(page,'roster',version.teacherSource,version.teachers,rosterCorners);
  const headers = await page.evaluate(async () => {
    const {reviewHeaders} = await import('./scanner-ui.js');
    const mount = document.createElement('div');
    document.body.replaceChildren(mount);
    const result = reviewHeaders(['9','6-1'].map(printedId=>({
      id:printedId.split('-')[0],printedId,raw:printedId+' | 08:00-08:40',
      start:'08:00',end:'08:40',thumb:document.createElement('canvas')
    })),{mount});
    mount.querySelector('input').value='1';
    mount.querySelector('button').click();
    return result;
  });
  assert.deepEqual(headers.map(p=>p.printedId),['1','6-1']);
  assert.match(headers[0].raw,/^9 /);
  console.log('Model selection, cancellation, worker cleanup, retry and corrected period labels passed.');
}

async function checkRotations(page){
  const colors=await page.evaluate(async()=>{
    const {sourceCrop}=await import('./scanner.js');
    const c=document.createElement('canvas');
    c.width=160;c.height=100;
    const ctx=c.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,160,100);
    ctx.fillStyle='red';ctx.fillRect(0,0,80,50);
    ctx.fillStyle='green';ctx.fillRect(0,50,80,50);
    ctx.fillStyle='blue';ctx.fillRect(80,50,80,50);
    const file=await new Promise(resolve=>c.toBlob(resolve));
    const result=[];
    for(let turns=0;turns<4;turns++){
      const w=turns%2?100:160,h=turns%2?160:100;
      const canvas=await sourceCrop(file,{
        turns,sourceWidth:w,sourceHeight:h,rectifiedWidth:w,rectifiedHeight:h,
        corners:[{x:0,y:0},{x:w-1,y:0},{x:w-1,y:h-1},{x:0,y:h-1}]
      },[5,5,30,30]);
      result.push([...canvas.getContext('2d').getImageData(15,15,1,1).data]);
    }
    return result;
  });
  assert.deepEqual(colors,[[255,0,0,255],[0,128,0,255],[0,0,255,255],[255,255,255,255]]);
}

async function checkCustomDay(page){
  const labels=['First','6-1','Lab','Lunch'];
  const profile={
    name:'Example Academy',nameMn:'',classes:['Blue','Gold'],weekdays:[5],timeZone:'Asia/Tokyo',
    periods:periods.map((p,i)=>({...p,id:labels[i]})),lunch:{Blue:'Lunch',Gold:'Lunch'}
  };
  const classes=Array.from({length:6},(_,i)=>i%2?['Gold','','Blue','']:['Blue','Gold','','']);
  const photo=await page.evaluate(sheet,{samples:classes,periods:profile.periods,variant:'custom',scale:1});
  await openPhoto(page,photo,false,classes.length,false,profile);
  await page.getByText('Select the Saturday grid').waitFor();
  await page.getByRole('button',{name:'Check grid'}).click();
  await page.getByRole('button',{name:'Read selected cells'}).click();
  const confirm=page.getByRole('button',{name:'Confirm period times'});
  await confirm.waitFor();
  for(const [i,p] of profile.periods.entries()){
    assert.equal(await page.getByLabel('Period ID '+(i+1)).inputValue(),p.id);
    await page.getByLabel('Start for period '+p.id).fill(p.start);
    await page.getByLabel('End for period '+p.id).fill(p.end);
  }
  await confirm.click();
  const result=await page.evaluate(()=>window.reading);
  assert.deepEqual(result.periods.map(p=>p.id),labels);
  assert.equal(result.cells.length,classes.length*labels.length);
  const filled=result.cells.filter(c=>c.raw);
  for(const c of filled){
    assert.equal(c.raw,c.wholeCellText);
    assert.equal(c.status,'review');
  }
  for(const name of profile.classes)assert.ok(filled.some(c=>c.raw===name));
  console.log('Saturday OCR preserved the custom class and period labels for review.');
}

async function checkCache(page){
  let workers=0;
  const count=()=>workers++;
  page.on('worker',count);
  await page.evaluate(async({photo,teachers,periods})=>{
    const {withWeekdayScanner}=await import('./scanner.js');
    const blob=await (await fetch(photo)).blob();
    const file=new File([blob],'sample.png',{type:blob.type});
    const mount=document.createElement('div');
    document.body.replaceChildren(mount);
    window.group=withWeekdayScanner(async scan=>{
      const reads=[];
      for(let day=0;day<3;day++){
        const result=await scan(file,{kind:'day',day,teachers,periods,mount});
        reads.push({calls:result.recognitions,reused:result.reused,cells:result.cells.map(c=>c.raw)});
      }
      return reads;
    });
    window.group.catch(()=>{});
  },{photo:version.photos[0],teachers:version.teachers,periods});
  for(let i=0;i<3;i++){
    await page.getByRole('button',{name:'Check grid'}).click();
    const language=page.getByLabel('Text language');
    assert.equal(await language.inputValue(),i?'eng':'both');
    if(i!==1)await language.selectOption(i?'both':'eng');
    await page.getByRole('button',{name:'Read selected cells'}).click();
    await page.getByRole('button',{name:'Confirm period times'}).click();
  }
  const [first,repeat,switched]=await page.evaluate(()=>window.group);
  page.off('worker',count);
  assert.ok(first.calls>0 && switched.calls>0);
  assert.equal(workers,2);
  assert.deepEqual(repeat.cells,first.cells);
  assert.equal(repeat.calls,0);
  assert.equal(repeat.reused,first.calls+first.reused);
  console.log('Repeated sheet OCR calls '+first.calls+' → '+repeat.calls+
    '. Changed languages started a fresh worker ('+switched.calls+' calls).');
}

async function checkBatch(page, url) {
  await page.goto(url+'?library');
  page.on('dialog',dialog=>dialog.accept());
  await page.locator('#backupFile').setInputFiles('docs/examples/Classframe-demo.json');
  await page.locator('[data-action="edit"]').click();
  await page.locator('#batch').setInputFiles([0,1,2].map(i=>({
    name:i+'.png',mimeType:'image/png',buffer:Buffer.from(version.photos[i].split(',')[1],'base64')
  })));
  let workers=0;
  page.on('worker',()=>workers++);
  await page.locator('#batchStart').click();
  for (let i=0;i<2;i++) {
    for (const name of ['Check grid','Read selected cells','Confirm period times']) {
      await page.getByRole('button',{name,exact:true}).click();
    }
  }
  // The third photo was selected but its crop was never confirmed.
  await page.getByRole('button',{name:'Check grid'}).waitFor();
  assert.equal(workers,1);
  const closed=page.workers()[0].waitForEvent('close');
  await page.locator('#stop').click();
  await closed;
  const days = await page.evaluate(async () => {
    const {list}=await import('./storage.js');
    const [draft]=await list('drafts');
    return draft.version.days;
  });
  for (const i of [0,1]) {
    assert.equal(days[i].reviewed,false);
    assert.deepEqual(days[i].cells.map(c=>c.raw),version.days[i].cells.map(c=>c.raw));
  }
  assert.deepEqual(days.slice(2),version.days.slice(2));
  await page.click('[data-tab=review]');
  await page.selectOption('#filter','filled');
  await page.locator('[data-cellid]').first().click();
  await page.click('#viewCrop');
  const crop=await page.waitForSelector('.sourceCrop canvas');
  assert.ok(await crop.evaluate(canvas=>{
    const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    return data.some((v,i)=>i%4===0 && v<96);
  }),'expected printed ink in the saved crop');
  await page.click('#close');
  console.log('Batch reuse, source crop, saved days and cancellation before the third scan passed.');
}

const server = spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory','docs'],
  {stdio:['ignore','pipe','ignore']});
let browser;
try {
  const [line] = await once(server.stdout,'data',{signal:AbortSignal.timeout(5000)});
  const port = /port (\d+)/.exec(line)[1];
  browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  const page = await browser.newPage();
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  const url = 'http://127.0.0.1:'+port+'/';
  await page.goto(url);
  await page.getByText('Timetable ready offline',{exact:true}).waitFor();
  await page.getByRole('button',{name:/Save scanner/}).click();
  await page.getByText(/Scanning ready offline/).waitFor();
  await page.context().setOffline(true);
  await scan(page,'roster',version.teacherSource,version.teachers,rosterCorners);
  for (const [i,day] of version.days.slice(0,benchmark?5:1).entries()) {
    const rows = version.teachers.map(t=>periods.map(p=>day.cells.find(c=>c.row===t.row && c.period===p.id).raw));
    await scan(page,'day '+(i+1),version.photos[i],rows,[[56,255],[1144,255],[1144,663],[56,663]]);
  }
  if (benchmark) {
    const profile={name:'Saturday School',nameMn:'',timeZone:'Asia/Tokyo',weekdays:[5],
      classes:['Blue','Gold','Year 2','Year 3'],lunch:{},periods:periods.map((p,i)=>({...p,id:'P'+(i+1)}))};
    const schools={
      custom:profile,
      'custom codes':{...profile,classes:['7C','8D','10-A','12B']},
      'custom bilingual':{...profile,classes:['Бүлэг А','Бүлэг Б','Year 4','Year 7']}
    };
    const rooms=samples.map((row,i)=>i===2?['7B418','','8A216','12B305']:row);
    const variants=[
      ['clean'],['faded'],['shaded'],['reverse'],['inverted'],['small',.55],['tiny',.38],
      ['compressed',.43],['compact',.5],['shaded',.7],['reverse',.8],['custom'],['custom',.65],
      ['rooms',.48],['rooms',.6],['custom codes'],['custom codes',.48],
      ['custom bilingual'],['custom bilingual',.55]
    ];
    for(const [variant,scale=1] of variants){
      const custom=schools[variant];
      const expected=custom?samples.map((row,i)=>row.map((v,j)=>v?custom.classes[(i+j)%4]:'')):
        variant==='rooms'?rooms:samples;
      const photo=await page.evaluate(sheet,{samples:expected,periods:custom?.periods??periods,variant,scale});
      const corners=[[40,240],[840,240],[840,636],[40,636]].map(pair=>pair.map(n=>n*scale));
      await scan(page,variant+(scale<1?' '+scale:''),photo,expected,corners,custom);
    }
  }
  if (!benchmark) {
    await checkRotations(page);
    await checkCustomDay(page);
    await checkCache(page);
    await checkBatch(page,url);
    await checkRecovery(browser,url,errors);
  }
  assert.deepEqual(errors,[]);
  if (benchmark) printSummary();
} finally {
  server.kill();
  await browser?.close();
}
