const CACHE = "samsaku-public-v3";
const CACHE_PREFIX = "samsaku-public-";
const SHARE_CACHE = "samsaku-share-v1";
const SHARE_KEY = "/_shared-receipt";
const PRECACHE_URLS = ["/icon.svg", "/manifest.webmanifest"];

self.addEventListener("install", event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PRECACHE_URLS)));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function handleShareTarget(req) {
  try {
    const form = await req.formData();
    let file = form.get("receipt");
    if (!(file instanceof File) || file.size === 0) {
      for (const value of form.values()) {
        if (value instanceof File && value.size > 0) {
          file = value;
          break;
        }
      }
    }
    const rawNote = [form.get("title"), form.get("text")]
      .filter(v => typeof v === "string" && v.trim())
      .join(" ")
      .trim()
      .slice(0, 240);
    if (file instanceof File && file.size > 0) {
      const shareCache = await caches.open(SHARE_CACHE);
      const headers = new Headers({
        "Content-Type": file.type || "image/jpeg",
        "X-Share-Filename": encodeURIComponent(file.name || "bukti-share.jpg"),
      });
      if (rawNote) {
        headers.set("X-Share-Note", encodeURIComponent(rawNote));
      }
      await shareCache.put(SHARE_KEY, new Response(await file.arrayBuffer(), { headers }));
      return Response.redirect("/?shared=receipt", 303);
    }
  } catch {
    // Fall through to app root cleanly if malformed share payload
  }
  return Response.redirect("/", 303);
}

self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);

  if (
    req.method === "POST" &&
    url.origin === self.location.origin &&
    url.searchParams.get("share-target") === "1"
  ) {
    event.respondWith(handleShareTarget(req));
    return;
  }

  const isSharedLanding =
    req.method === "GET" &&
    url.origin === self.location.origin &&
    url.pathname === "/" &&
    url.searchParams.get("shared") === "receipt";

  if (
    req.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/v1/") ||
    url.pathname === "/health" ||
    (url.search && !isSharedLanding) ||
    req.headers.has("authorization") ||
    req.headers.has("X-Dev-Token")
  ) {
    return;
  }

  const isHtmlNav =
    isSharedLanding ||
    req.mode === "navigate" ||
    url.pathname === "/" ||
    (req.headers.get("accept") || "").includes("text/html");

  if (isHtmlNav) {
    event.respondWith(
      fetch(isSharedLanding ? new Request("/") : req)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put("/", copy));
          }
          return res;
        })
        .catch(async () => (await caches.match("/")) || (await caches.match(req)))
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(CACHE).then(async cache => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const response = await fetch(req);
        if (response.ok) await cache.put(req, response.clone());
        return response;
      })
    );
    return;
  }

  if (PRECACHE_URLS.includes(url.pathname)) {
    event.respondWith(
      caches.open(CACHE).then(async cache => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then(res => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});
