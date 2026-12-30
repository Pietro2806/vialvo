/* Generated at build time: precaches the whole app so it opens with no network. */
const VERSION = '84f253d0e603';
const FILES = ["./assets/academy-DL3idIaQ.js","./assets/advisory-DPkSd139.js","./assets/charts-DdEfT1vr.js","./assets/checklist-BaNB_4CH.js","./assets/cities-E82cV5Hh.js","./assets/finance-DodGCMu3.js","./assets/index-BQY-HWwF.css","./assets/index-DhF6IqNz.js","./assets/inter-latin-wght-normal-CYcOjjCb.woff2","./assets/more-B-y9BD2h.js","./assets/planning-bf5E6d3S.js","./assets/profile-CAPtRvCQ.js","./assets/report-DEe26skQ.js","./assets/runwayChart-CzvSgXZb.js","./assets/simulator-C8XFPzQq.js","./assets/specialist-Dz1uUGEb.js","./assets/spending-jNu8eD4A.js","./assets/tracking-D6xOhsOE.js","./assets/transfer-BbFKzeW_.js","./assets/urbanist-latin-wght-normal-BZhauAuT.woff2","./assets/wealth-CKLpSD_z.js","./boot.js","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon.svg","./icons/maskable-512.png","./index.html","./manifest.webmanifest"];
const CACHE = `psf-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (c) => {
      await c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
      // Some hosts answer ./index.html with a redirect to ./ and the browser refuses a redirected response
      // for a navigation, so it is stored again as a plain one.
      await Promise.all(
        FILES.map(async (f) => {
          const res = await c.match(f, { ignoreVary: true });
          if (res?.redirected) await c.put(f, new Response(await res.blob(), { status: res.status, headers: res.headers }));
        }),
      );
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      // Only this app's caches: other sites may share the origin (e.g. github.io project pages).
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('psf-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  // The app's own address resolves to the shell of this build; anything not precached is left to the network.
  const isShell = path === '' || path === 'index.html';
  if (!isShell && !FILES.includes(`./${path}`)) return;
  event.respondWith(
    // Cache first: each build has its own cache, so page and assets never get out of step.
    caches.open(CACHE).then(async (cache) => (await cache.match(isShell ? './index.html' : `./${path}`, { ignoreSearch: true, ignoreVary: true })) || fetch(request)),
  );
});
