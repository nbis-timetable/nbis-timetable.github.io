// Run against an isolated copy served from docs, with a fresh browser profile.
// The school simulation uses a local server and the fictional practice backup.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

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
