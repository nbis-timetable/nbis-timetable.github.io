// A failed registration must never block the normal online timetable.
const byId = id => document.getElementById(id);
const t = (en, mn) => document.documentElement.lang === 'mn' ? mn : en;
let worker, feed, registrationFailed = false, ocr = 'checking';
let started = false;

export function setFeedStatus(next) {
  feed = next;
  render();
}

function render() {
  const warning = byId('connection');
  if (!warning) return;
  const offline = !navigator.onLine;
  const stale = feed && (feed.stale || offline);
  warning.hidden = !offline && !stale;
  if (stale) {
    const date = new Intl.DateTimeFormat(t('en-GB','mn-MN'), {
      timeZone:'Asia/Ulaanbaatar', month:'short', day:'numeric', year:'numeric',
      hour:'2-digit', minute:'2-digit', hourCycle:'h23'
    }).format(new Date(feed.checked));
    const reason = offline ? t('Offline','Интернэтгүй') : t('Update unavailable','Шинэчлэлт авах боломжгүй');
    warning.textContent = reason + ' · ' + t(
      'Last checked ' + date + ' (Ulaanbaatar). The timetable may have changed.',
      'Сүүлд шалгасан хугацаа ' + date + ' (Улаанбаатар). Хуваарь өөрчлөгдсөн байж болно.'
    );
  } else if (offline) {
    warning.textContent = t('Offline · Changes stay on this device.', 'Интернэтгүй · Өөрчлөлт энэ төхөөрөмжид хадгалагдана.');
  }
  const status = byId('offlineState');
  const route = new URLSearchParams(location.search);
  const isViewer = !['new','library','mine','schools','student'].some(k => route.has(k));
  if (route.has('school')) {
    status.textContent = t('Private school · Sign-in and an internet connection required.',
      'Хаалттай сургууль · Нэвтрэх болон интернэт холболт шаардлагатай.');
    if (offline) warning.textContent = t('Offline · Reconnect to check access.',
      'Интернэтгүй · Эрхээ шалгуулахын тулд дахин холбогдоно уу.');
    byId('saveOcr').hidden=true;
    return;
  } else if (registrationFailed || (isViewer && feed && !feed.saved)) {
    status.textContent = t('Offline storage unavailable in this browser.', 'Энэ хөтөчид офлайн хадгалах боломжгүй.');
  } else if (worker && !isViewer) {
    status.textContent = (route.has('schools') || route.has('student'))
      ? t('School files ready offline', 'Сургуулийн файлуудыг интернэтгүй нээхэд бэлэн')
      : t('Personal library ready offline', 'Хуваарийн санг интернэтгүй ашиглахад бэлэн');
  } else if (worker && feed === null) {
    status.textContent = t('No saved school timetable yet.', 'Сургуулийн хуваарь хадгалагдаагүй байна.');
  } else if (!worker || (isViewer && !feed)) {
    status.textContent = t('Preparing offline access…', 'Офлайн горимыг бэлдэж байна…');
  } else {
    status.textContent = t('Timetable ready offline', 'Хуваарийг интернэтгүй үзэхэд бэлэн');
  }
  const button = byId('saveOcr');
  button.hidden = !worker || ocr === 'checking' || ocr === 'ready';
  button.disabled = offline || ocr === 'saving';
  if (ocr === 'ready') status.textContent += t(' · Scanning ready offline', ' · Зураг танихад бэлэн');
  button.textContent = ocr === 'saving' ? t('Saving scanner…','Хадгалж байна…')
    : ocr === 'error' ? t('Retry scanner download','Дахин татах')
    : t('Save scanner for offline use (7 MB)','Зураг таних багцыг татах (7 МБ)');
}

function askWorker(action) {
  if (!worker) return;
  const target = worker;
  const channel = new MessageChannel();
  const finish = result => {
    clearTimeout(timer);
    channel.port1.close();
    if (target === worker) {
      ocr = result;
      render();
    }
  };
  const timer = setTimeout(() => finish('error'), action === 'save-ocr' ? 180000 : 8000);
  channel.port1.onmessage = event => finish(event.data);
  try { target.postMessage(action, [channel.port2]); } catch { finish('error'); }
}

export function startOffline() {
  if (started || !byId('connection')) return;
  started = true;
  window.addEventListener('online', render);
  window.addEventListener('offline', render);
  new MutationObserver(render).observe(document.documentElement, {attributes:true,attributeFilter:['lang']});
  byId('saveOcr').onclick = () => {
    ocr = 'saving';
    render();
    askWorker('save-ocr');
  };
  const connect = () => {
    worker = navigator.serviceWorker.controller;
    if (worker) {
      registrationFailed = false;
      askWorker('check-ocr');
    }
    render();
  };
  const unavailable = () => {
    if (!worker) registrationFailed = true;
    render();
  };
  try {
    if (!('serviceWorker' in navigator)) return unavailable();
    navigator.serviceWorker.addEventListener('controllerchange', connect);
    connect();
    navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(reg => {
      const installing = reg.installing;
      if (installing) installing.addEventListener('statechange', () => {
        if (installing.state === 'redundant') unavailable();
      });
      if (!reg.installing && !reg.waiting && !reg.active) unavailable();
    }).catch(unavailable);
  } catch { unavailable(); }
}
