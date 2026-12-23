// Cache only the published app. The validated school feed has a separate store
// in school-feed.js. Personal schedules and photos never pass through this cache.
const root = new URL('./', self.location.href);
const key = path => new URL(path, root).href;
const prefix = 'classframe:' + root.pathname + ':assets:';
const version = '4';
const appCache = prefix + version;
const ocrCache = prefix + 'ocr-1';
const core = [
  'index.html', 'entry.js', 'school.css', 'school.js', 'offline.js', 'school-feed.js',
  'student-file.js', 'student-library.js', 'profile.js', 'profile-form.js', 'school-access.js',
  'ui.js', 'clock.js', 'icons.js', 'public-model.js', 'public-schema.js', 'public-export.js',
  'model.js', 'manage.js', 'generator.js', 'storage.js', 'term-corrections.js', 'timetable.js',
  'scanner.js', 'scanner-geometry.js', 'scanner-image.js', 'scanner-ui.js', 'scanner-worker.js', 'scanner.css',
  'assets/brand.svg', 'assets/inter.woff2',
  'practice.html', 'practice.js', 'practice.css', 'examples/Classframe-demo.json', 'examples/Example-Academy.json'
].map(key);
const models = [
  'ocr/tesseract.esm.min.js', 'ocr/worker.min.js', 'ocr/tesseract-core-lstm.wasm.js',
  'ocr/eng.traineddata.gz', 'ocr/mon.traineddata.gz'
].map(key);

async function saveFiles(name, urls) {
  const cache = await caches.open(name);
  // addAll commits the batch only when every required file is available.
  await cache.addAll(urls.map(url => new Request(url, {cache:'reload'})));
}

self.addEventListener('install', event => event.waitUntil(saveFiles(appCache, core)));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const old = (await caches.keys()).filter(name =>
    name.startsWith(prefix) && name !== appCache && name !== ocrCache);
  await Promise.all(old.map(name => caches.delete(name)));
  await self.clients.claim();
})()));

// Avoid forcing a large model download on students who only read the timetable.
let saving;
self.addEventListener('message', event => {
  const action = event.data;
  if (!['check-ocr','save-ocr'].includes(action) || !event.ports[0]) return;
  event.waitUntil((async () => {
    try {
      if (action === 'save-ocr') {
        saving ??= saveFiles(ocrCache, models).finally(() => { saving = undefined; });
        await saving;
      }
      const cache = await caches.open(ocrCache);
      const stored = new Set((await cache.keys()).map(r => r.url));
      event.ports[0].postMessage(models.every(url => stored.has(url)) ? 'ready' : 'available');
    } catch {
      event.ports[0].postMessage('error');
    }
  })());
});

async function respond(request, url, model) {
  let cache, saved;
  try {
    cache = await caches.open(model ? ocrCache : appCache);
    saved = await cache.match(url);
  } catch {
    // A browser may refuse storage even when networking still works.
  }
  if (saved && (model || self.navigator.onLine === false)) return saved;
  const controller = new AbortController();
  const timer = saved && setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(request, {signal:controller.signal});
    // Never replace the offline copy with a login redirect or captive portal.
    const html = response.headers.get('content-type')?.includes('text/html');
    if (!response.ok || response.redirected || (html && !url.endsWith('.html'))) {
      return saved || response;
    }
    // Keep navigation URLs with school IDs out of the shared shell entry.
    if (!model && cache && !new URL(request.url).searchParams.has('school') &&
        !response.headers.get('cache-control')?.includes('no-store')) {
      try { await cache.put(url, response.clone()); } catch { /* Keep the live response. */ }
    }
    return response;
  } catch (error) {
    if (saved) return saved;
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

self.addEventListener('fetch', event => {
  const r = event.request;
  if (r.method !== 'GET' || r.headers.has('range')) return;
  const url = new URL(r.url);
  // Private requests always go directly to the network, even on navigation.
  if (url.origin !== root.origin || url.pathname.startsWith(root.pathname+'api/')) return;
  // The query selects a view in entry.js. All editor routes use the same shell.
  if (r.mode === 'navigate') {
    url.search = '';
    url.hash = ''; // Local school keys also share the offline app shell.
    if (url.href === root.href) url.pathname += 'index.html';
  }
  const model = models.includes(url.href);
  if (model || core.includes(url.href)) event.respondWith(respond(r, url.href, model));
});
