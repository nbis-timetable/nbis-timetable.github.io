import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {loadSchoolFeed} from '../docs/school-feed.js';

const docs = new URL('../docs/', import.meta.url);
const source = await readFile(new URL('sw.js', docs), 'utf8');
const live = JSON.parse(await readFile(new URL('timetable.json', docs), 'utf8'));
const base = 'https://school.example/timetable/';
const offline = async () => { throw new TypeError('Network disconnected'); };

// Minimal Cache Storage emulation. An unsuccessful batch cannot leave half a shell.
function storage() {
  const stores = new Map();
  return {
    keys: async () => [...stores.keys()],
    delete: async name => stores.delete(name),
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const items = stores.get(name);
      return {
        match: async url => items.get(url)?.clone(),
        put: async (url, data) => items.set(url, data.clone()),
        keys: async () => [...items.keys()].map(url => ({url})),
        async addAll(requests) {
          const files = await Promise.all(requests.map(async request => {
            assert.ok(request.url.startsWith(base));
            const data = await readFile(new URL(request.url.slice(base.length), docs));
            return [request.url, new Response(data)];
          }));
          for (const [url, response] of files) items.set(url, response);
        }
      };
    }
  };
}

async function worker() {
  const listeners = {};
  const caches = storage();
  const context = {
    self: {
      location:{href:base + 'sw.js'}, navigator:{onLine:true},
      clients:{claim:async () => {}},
      addEventListener:(type, fn) => { listeners[type] = fn; }
    },
    URL, Request, AbortController, setTimeout, clearTimeout, caches, fetch:offline
  };
  runInNewContext(source, context);
  function dispatch(type, fields = {}) {
    let pending;
    const handle = promise => { pending = promise; };
    listeners[type]({waitUntil:handle, respondWith:handle, ...fields});
    return pending;
  }
  await dispatch('install');
  return {
    caches, context, dispatch,
    request(path, mode = 'cors', method = 'GET') {
      const request = {url:new URL(path, base).href, method, mode, headers:new Headers()};
      return dispatch('fetch', {request});
    },
    async message(data) {
      let answer;
      await dispatch('message', {data, ports:[{postMessage: msg => { answer = msg; }}]});
      return answer;
    }
  };
}

test('cold offline navigation can load the viewer, library, editor and practice week', async () => {
  const {request} = await worker();
  for (const path of ['', '?library', '?new', '?new&custom', '?mine', '?default', '?schools', '?student', '?student#example', '?new&custom#example', '?school=alpha', 'index.html?library']) {
    const html = await (await request(path, 'navigate')).text();
    assert.match(html, /src="\.\/entry\.js"/);
  }
  assert.match(await (await request('practice.html', 'navigate')).text(), /practice\.js/);
  assert.equal((await (await request('examples/Classframe-demo.json')).json()).format, 'classframe-backup');
  assert.equal((await (await request('examples/Example-Academy.json')).json()).format,'classframe-student-v1');
  const assets = (await readdir(docs)).filter(path => /\.(css|js)$/.test(path) && path !== 'sw.js');
  for (const path of [...assets, 'assets/brand.svg', 'assets/inter.woff2']) {
    const file = await request(path);
    assert.ok(file?.ok, 'Missing offline asset ' + path);
    assert.ok((await file.arrayBuffer()).byteLength > 0);
  }
});

test('the worker ignores the live feed, uploads, arbitrary URLs and other sites', async () => {
  const {request} = await worker();
  for (const path of ['timetable.json','photos/0.jpg','private.json','../entry.js',
    'https://elsewhere.example/timetable/index.html','entry.js?token=sample']) {
    assert.equal(request(path), undefined);
  }
  assert.equal(request('entry.js','cors','POST'), undefined);
});

test('private APIs always bypass the worker and a school URL cannot replace the public shell',async()=>{
  const {request,context}=await worker();
  for(const path of ['api/session','api/schools','api/schools/alpha','api/schools/alpha/schedule','api/schools/beta/members']){
    assert.equal(request(path),undefined);
    assert.equal(request(path,'navigate'),undefined);
    assert.equal(request(path,'cors','PUT'),undefined);
  }
  context.fetch=async()=>new Response('private navigation',{headers:{'Content-Type':'text/html'}});
  assert.equal(await (await request('?school=alpha','navigate')).text(),'private navigation');
  context.fetch=offline;
  assert.match(await (await request('','navigate')).text(),/entry\.js/);
});

test('offline scanning is optional and covers all five scanner dependencies', async () => {
  const {request, message} = await worker();
  assert.equal(await message('check-ocr'), 'available');
  await assert.rejects(request('ocr/worker.min.js'), /disconnected/);
  assert.equal(await message('save-ocr'), 'ready');
  assert.equal(await message('check-ocr'), 'ready');
  for (const file of ['worker.min.js','tesseract.esm.min.js','tesseract-core-lstm.wasm.js',
    'eng.traineddata.gz','mon.traineddata.gz']) {
    assert.ok((await request('ocr/' + file)).ok);
  }
});

test('a bad server response cannot replace a working script', async () => {
  const {request, context} = await worker();
  const original = await (await request('entry.js')).text();
  context.fetch = async () => new Response('Unavailable', {status:503});
  assert.equal(await (await request('entry.js')).text(), original);
  context.fetch = async () => new Response('<html>Sign in</html>', {headers:{'Content-Type':'text/html'}});
  assert.equal(await (await request('entry.js')).text(), original);
  context.fetch = async () => new Response('updated script');
  assert.equal(await (await request('entry.js')).text(), 'updated script');
  context.fetch = offline;
  assert.equal(await (await request('entry.js')).text(), 'updated script');
});

test('activation preserves the feed and caches owned by other applications', async () => {
  const {caches, dispatch} = await worker();
  await caches.open('another-app');
  await caches.open('classframe:public-feed-v1');
  await caches.open('classframe:/timetable/:assets:old');
  await dispatch('activate');
  const names = await caches.keys();
  assert.ok(names.includes('another-app') && names.includes('classframe:public-feed-v1'));
  assert.ok(!names.includes('classframe:/timetable/:assets:old'));
});

function feedEnvironment(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (previous) Object.defineProperty(globalThis, 'caches', previous);
    else delete globalThis.caches;
  });
  globalThis.caches = storage();
  globalThis.fetch = async () => Response.json(live);
}

test('the last validated feed survives a new visit, malformed updates and reconnection', async t => {
  feedEnvironment(t);
  const first = await loadSchoolFeed();
  assert.equal(first.stale, false);
  assert.equal(first.saved, true);
  globalThis.fetch = offline;
  assert.deepEqual(await loadSchoolFeed(), {...first, stale:true});
  globalThis.fetch = async () => Response.json({...live, teachers:['private']});
  assert.deepEqual(await loadSchoolFeed(), {...first, stale:true});
  const next = {...live, term:'7', edition:'ffffffffffff'};
  globalThis.fetch = async () => Response.json(next);
  const refreshed = await loadSchoolFeed(first);
  assert.equal(refreshed.stale, false);
  assert.deepEqual(refreshed.data, next);
  globalThis.fetch = offline;
  assert.deepEqual((await loadSchoolFeed()).data, next);
});

test('storage restrictions do not prevent online viewing or reuse in the current tab', async t => {
  feedEnvironment(t);
  globalThis.caches.open = async () => { throw Error('Storage disabled'); };
  const first = await loadSchoolFeed();
  assert.deepEqual(first.data, live);
  assert.equal(first.saved, false);
  globalThis.fetch = offline;
  assert.deepEqual(await loadSchoolFeed(first), {...first, stale:true});
  assert.equal(await loadSchoolFeed(), undefined);
});

test('a first visit without a connection does not invent a schedule', async t => {
  feedEnvironment(t);
  globalThis.fetch = offline;
  assert.equal(await loadSchoolFeed(), undefined);
});
