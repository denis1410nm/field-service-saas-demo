// Offline support for technicians: their job list and job pages stay readable
// without signal. Network first, so nothing stale is shown while online.
const PAGES = "fsl-pages-v1";
const ASSETS = "fsl-assets-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const isJobPage = (url) => url.pathname === "/jobs" || url.pathname.startsWith("/jobs/");

async function savePage(url) {
  const res = await fetch(url, { credentials: "same-origin" });
  // A redirect means signed out: never store that as the job page.
  if (res.ok && !res.redirected) await (await caches.open(PAGES)).put(url, res.clone());
  const html = await res.text();
  const assets = await caches.open(ASSETS);
  const files = [...new Set(html.match(/\/_next\/static\/[^"'\\ )]+/g) ?? [])];
  await Promise.all(files.map((f) => assets.match(f).then((hit) => hit || assets.add(f).catch(() => {}))));
}

self.addEventListener("message", (event) => {
  if (event.data?.type !== "save") return;
  event.waitUntil(Promise.all(event.data.urls.map((u) => savePage(u).catch(() => {}))));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then(async (res) => {
            if (res.ok) await (await caches.open(ASSETS)).put(request, res.clone());
            return res;
          }),
      ),
    );
    return;
  }

  if (request.mode === "navigate" && isJobPage(url)) {
    event.respondWith(
      fetch(request)
        .then(async (res) => {
          if (res.ok && !res.redirected) await (await caches.open(PAGES)).put(request, res.clone());
          return res;
        })
        .catch(async () => (await caches.match(request, { ignoreVary: true })) || Response.error()),
    );
  }
});
