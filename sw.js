/* 홈 화면 앱용 서비스워커: 항상 최신 데이터를 먼저 받고(network-first), 오프라인일 때만 저장본을 보여줍니다. */
const CACHE = "donsan-v494";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req, { cache: "no-cache" }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});

// 푸시 알림(중계 서버 /v1/push): 내용 없이 '깨우기'만 오면 마지막 알림을 받아 보여 줌 — relay/src/push.js
const RELAY = "https://donsan-relay.donsan.workers.dev";
self.addEventListener("push", (e) => e.waitUntil((async () => {
  let m = {};
  try { m = e.data ? e.data.json() : await (await fetch(RELAY + "/v1/push/latest", { cache: "no-store" })).json(); } catch {}
  const h = (new Date().getUTCHours() + 9) % 24;
  return self.registration.showNotification(m.title || "돈산", {
    body: m.body || "새 소식이 있어요", icon: "icons/icon-192.png", badge: "icons/favicon-32.png",
    tag: m.topic || "donsan", data: { url: m.url || "/" }, silent: h >= 22 || h < 7,
  });
})()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => new URL(x.url).origin === location.origin);
    if (c) { c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
