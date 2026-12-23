// Run against an isolated copy served from docs, with a fresh browser profile.
// The school simulation uses a local server and the fictional practice backup.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';

const origin = 'http://127.0.0.1:8031/';
let server;
async function startServer() {
  server = spawn('python3', ['-u', '-m', 'http.server', '8031', '--bind', '127.0.0.1', '--directory', 'docs'],
    {stdio:['ignore','pipe','inherit']});
  const [line] = await once(server.stdout, 'data', {signal:AbortSignal.timeout(5000)});
  assert.match(String(line), /Serving HTTP/);
}
async function stopServer() {
  if (!server || server.exitCode !== null) return;
  const stopped = once(server, 'exit');
  server.kill();
  await stopped;
  server = undefined;
}
async function checkSchools(session,initial){
  const page=await session.newPage();
  await page.setViewportSize({width:360,height:800});
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),page.url());
  const schools=()=>page.getByRole('link',{name:'Schools',exact:true}).click();
  const open=async path=>{
    await page.setInputFiles('#schoolFile',path);
    await page.waitForSelector('#saveFile');
    await page.click('#saveFile');
    await page.waitForSelector('#classSelect');
  };
  const saved=page.locator('.schoolList [id^=remove-]');
  await page.goto(origin);
  await schools();
  await page.waitForSelector('#openFile');
  await page.getByText(/School files ready offline/).waitFor();
  await fits();
  const download=page.waitForEvent('download');
  await page.getByText('Download sample').click();
  const example=JSON.parse(await readFile(await (await download).path(),'utf8'));
  await page.getByText('Try example').click();
  await page.getByRole('heading',{name:'Class Blue timetable'}).waitFor();
  await page.getByRole('button',{name:'Saturday'}).click();
  await page.locator('#grid').getByText('Saturday').waitFor();
  await page.selectOption('#classSelect','Gold');
  await page.reload();
  await page.getByRole('heading',{name:'Class Gold timetable'}).waitFor();
  await fits();
  await page.click('#newTimetable');
  assert.equal(await page.inputValue('#schoolName'),example.profile.name);
  assert.equal(await page.inputValue('#schoolClasses'),'Blue, Gold');
  assert.ok(await page.isChecked('#weekday5'));
  assert.ok(!await page.isChecked('#weekday4'));
  await page.fill('input[name=name]','Another term');
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-action=resume]');
  const draft=await page.evaluate(async()=> (await (await import('./storage.js')).list('drafts'))[0].version);
  assert.deepEqual(draft.profile,example.profile);
  assert.deepEqual(draft.teachers,[]);
  assert.ok(draft.days.every(day=>!day.scanned && !day.cells.length));
  const summaries=await page.evaluate(async()=>{
    const {libraryItems}=await import('./storage.js');
    return {versions:await libraryItems('versions'),drafts:await libraryItems('drafts')};
  });
  assert.equal(summaries.versions[0].teacherCount,4);
  assert.equal(summaries.drafts[0].version.days,5);
  assert.equal(summaries.drafts[0].version.profile.name,'Example Academy');
  assert.doesNotMatch(JSON.stringify(summaries),/teacherSource|photos|data:image|teachers|cells/);
  await page.click('#localSchools');
  await page.setInputFiles('#schoolFile','docs/examples/Classframe-demo.json');
  await page.getByText(/Open private backups/).waitFor();
  assert.equal(await saved.count(),0);
  const file=data=>({name:'copy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await page.setInputFiles('#schoolFile',file(example));
  await page.click('#cancelFile');
  assert.equal(await saved.count(),0);
  await open(file(example));
  const first=page.url();
  assert.match(first,/\?student#[a-f0-9]{64}$/);
  assert.equal(await page.inputValue('#classSelect'),'Blue');
  await page.selectOption('#classSelect','Gold');
  await schools();
  await open(file(example));
  assert.equal(page.url(),first);
  assert.equal(await page.inputValue('#classSelect'),'Gold');
  await schools();
  const other=structuredClone(example);
  other.profile.name='Other Academy';
  other.profile.nameMn='Өөр сургууль';
  await open(file(other));
  assert.notEqual(page.url(),first);
  assert.equal(await page.inputValue('#classSelect'),'Blue');
  await page.locator('.schoolname').getByText('Other Academy').waitFor();
  await page.click('#settings');
  await page.selectOption('#pref-lang','mn');
  await page.click('#apply');
  await page.locator('.schoolname').getByText('Өөр сургууль').waitFor();
  await fits();
  await page.click('#settings');
  await page.selectOption('#pref-lang','en');
  await page.click('#apply');
  await schools();
  await page.waitForSelector('#openFile');
  assert.equal(await saved.count(),2);
  const row=page.locator('.schoolList article').filter({has:page.locator('[id^=remove-]'),hasText:'Example Academy'});
  page.once('dialog',dialog=>dialog.accept());
  await row.getByRole('button',{name:'Remove'}).click();
  await row.waitFor({state:'detached'});
  assert.equal(await saved.count(),1);
  await page.goto(first);
  await page.getByRole('alert').waitFor();
  assert.equal(await page.locator('#classSelect,#grid').count(),0);
  await page.goto(origin+'?student#active');
  await page.getByRole('alert').waitFor();
  await page.goto(origin+'?student&school=academy#example');
  await page.getByText('Private schools require the Classframe school server.').waitFor();
  assert.equal(await page.locator('#grid').count(),0);
  await page.goto(origin+'?default');
  await page.waitForSelector('#classSelect');
  assert.equal(await page.inputValue('#classSelect'),'9B');
  assert.equal(await page.locator('.meta').innerText(),initial);
  await page.close();
  console.log('Offline school switching, sample, draft reuse, validation, deduplication and removal passed.');
}

const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
try {
  await startServer();
  const session = await browser.newContext({viewport:{width:390, height:844}});
  const errors = [];
  session.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  session.setDefaultTimeout(15000);
  const viewer = await session.newPage();
  await viewer.goto(origin);
  await viewer.getByText('Timetable ready offline', {exact:true}).waitFor();
  assert.equal(await viewer.locator('#signIn').count(),0);
  const initial = await viewer.locator('.meta').innerText();
  assert.match(initial, /Edition [a-f0-9]+/);
  await viewer.getByRole('button', {name:/Save scanner/}).click();
  await viewer.getByText(/Scanning ready offline/).waitFor();
  console.log('The published assets and optional scanner are ready.');

  const saved = await session.newPage();
  await saved.goto(origin + '?library');
  const [chooser] = await Promise.all([
    saved.waitForEvent('filechooser'),
    saved.getByRole('button', {name:'Import backup'}).click()
  ]);
  await chooser.setFiles('docs/examples/Classframe-demo.json');
  const practice = saved.getByRole('heading', {name:/Practice week/});
  await practice.waitFor();

  await stopServer();
  await session.setOffline(true);
  await viewer.bringToFront();
  await viewer.reload();
  await viewer.getByText(/Last checked/).waitFor();
  await viewer.getByRole('heading', {name:'Class 9A timetable'}).waitFor();
  assert.equal(await viewer.locator('.meta').innerText(), initial);
  await viewer.getByRole('combobox', {name:'Class', exact:true}).selectOption({label:'Class 9B'});
  await viewer.getByRole('heading', {name:'Class 9B timetable'}).waitFor();
  console.log('The same edition opened offline and class switching works.');

  await checkSchools(session,initial);
  const unavailable=await session.newPage();
  await unavailable.goto(origin+'?school=academy');
  await unavailable.getByText('Private schools require the Classframe school server.').waitFor();
  assert.equal(await unavailable.locator('#grid,#signIn,#classSelect').count(),0);
  await unavailable.close();

  await saved.bringToFront();
  await saved.reload();
  await practice.waitFor();
  await saved.getByRole('button', {name:'Open', exact:true}).click();
  await saved.waitForURL(origin + '?mine');
  await saved.reload();
  await saved.getByText(/Practice week/).first().waitFor();
  await saved.getByText(/Scanning ready offline/).waitFor();
  await saved.goto(origin + '?new');
  await saved.getByRole('textbox', {name:'Version name'}).waitFor();
  console.log('The library, a saved personal schedule and the editor reopened offline.');

  const demo = await session.newPage();
  await demo.goto(origin + 'practice.html');
  await demo.getByRole('button', {name:'Student export'}).click();
  await demo.getByRole('button', {name:'Монгол'}).click();
  await demo.getByRole('heading', {name:'Жишээ хуваарь'}).waitFor();
  assert.equal(await demo.getByText(/Tutor [A-D]/).count(), 0);
  assert.ok(await demo.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  console.log('A fresh tab displays the bilingual example offline at mobile width.');

  await viewer.bringToFront();
  await startServer();
  await session.setOffline(false);
  await viewer.getByText(/Last checked/).waitFor({state:'hidden'});
  assert.equal(await viewer.locator('.meta').innerText(), initial);
  assert.deepEqual(errors, []);
  console.log('The connection recovered without losing the timetable.');
} finally {
  await Promise.all([browser.close(), stopServer()]);
}
