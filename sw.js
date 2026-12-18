/* Manutenção AC QR — avisos de vencimento 30 dias antes da próxima visita */
const CACHE = 'manutencao-avisos-v1';
const AVISOS_URL = '/__avisos.json';
const MARCOS = [30, 7, 1, 0];

self.addEventListener('install', (event) => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });

function diasAte(iso) {
  if (!iso) return null;
  const hoje = new Date(); hoje.setHours(12, 0, 0, 0);
  const d = new Date(iso + 'T12:00:00');
  return Math.round((d - hoje) / 86400000);
}
function marco(days) {
  if (days === null || days > 30) return null;
  if (days < 0) return 'vencida';
  for (let i = 0; i < MARCOS.length; i++) {
    if (days <= MARCOS[i] && (i === MARCOS.length - 1 || days > MARCOS[i + 1])) return String(MARCOS[i]);
  }
  return null;
}
function fmt(iso) { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; }
function texto(v, days) {
  if (days < 0) return v.kind + ' vencida há ' + Math.abs(days) + ' dia(s) (' + fmt(v.date) + ')';
  if (days === 0) return v.kind + ' vence HOJE (' + fmt(v.date) + ')';
  if (days === 1) return v.kind + ' vence amanhã (' + fmt(v.date) + ')';
  return v.kind + ' vence em ' + days + ' dia(s) (' + fmt(v.date) + ') — agende a próxima visita';
}

async function verificarAvisos() {
  const cache = await caches.open(CACHE);
  const res = await cache.match(AVISOS_URL);
  if (!res) return;
  const dados = await res.json();
  const notified = dados.notified || {};
  let mudou = false;
  for (const v of (dados.items || [])) {
    const days = diasAte(v.date);
    const m = marco(days);
    if (m === null) continue;
    const key = v.eqId + '|' + v.kind + '|' + v.date + '|' + m;
    if (notified[key]) continue;
    await self.registration.showNotification('❄️ ' + v.codigo + ' — ' + texto(v, days), {
      body: [v.tipo, v.local, v.cliente].filter(Boolean).join(' · '),
      tag: 'manutencao-' + key,
      renotify: true,
      requireInteraction: days <= 1,
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      data: { url: self.registration.scope }
    });
    notified[key] = new Date().toISOString();
    mudou = true;
  }
  if (mudou) {
    dados.notified = notified;
    await cache.put(AVISOS_URL, new Response(JSON.stringify(dados), { headers: { 'Content-Type': 'application/json' } }));
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'avisos-vencimento') event.waitUntil(verificarAvisos());
});
self.addEventListener('sync', (event) => {
  if (event.tag === 'avisos-vencimento') event.waitUntil(verificarAvisos());
});
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'verificar-avisos') event.waitUntil(verificarAvisos());
});
self.addEventListener('push', (event) => { event.waitUntil(verificarAvisos()); });
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) return c.focus(); }
    return clients.openWindow(url);
  }));
});
