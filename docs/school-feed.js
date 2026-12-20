import {validatePublic} from './public-schema.js';

const cacheName = 'classframe:public-feed-v1';
const url = new URL('./timetable.json', import.meta.url).href;

async function savedCopy() {
  try {
    const response = await (await caches.open(cacheName)).match(url);
    if (!response) return;
    const {data, checked} = await response.json();
    if (!Number.isFinite(checked) || checked <= 0 || !Number.isFinite(new Date(checked).getTime())) return;
    return {data:validatePublic(data), checked, saved:true, stale:true};
  } catch {
    // Storage may be unavailable, cleared or from an incompatible release.
  }
}

export async function loadSchoolFeed(current) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, {cache:'no-store', signal:controller.signal});
    if (!response.ok || response.redirected) throw Error('School timetable unavailable');
    const data = validatePublic(await response.json());
    const checked = Date.now();
    let saved = false;
    try {
      const cache = await caches.open(cacheName);
      await cache.put(url, new Response(JSON.stringify({data, checked}), {
        headers:{'Content-Type':'application/json'}
      }));
      saved = true;
    } catch {
      // Keep online access even if this device has no space for another copy.
    }
    return {data, checked, saved, stale:false};
  } catch {
    if (current) return {...current, stale:true};
    return await savedCopy();
  } finally {
    clearTimeout(timer);
  }
}
