/* Service worker: offline shell + per-lesson data cache.
 * Bump VERSION whenever index.html, styles.css, app.js, shadow.js, recorder.js, manifest.json or icons change
 * (tools/validate.py fails if they changed but VERSION did not). */
const VERSION = "v27";
const SHELL = `shell-${VERSION}`;
const DATA = "lessons-data";
const SHELL_FILES = [
  "./", "index.html", "styles.css", "app.js", "shadow.js", "recorder.js", "scenes.js", "examples.js", "manifest.json",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES.map((u) => new Request(u, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("shell-") && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (e) => { if (e.data === "skipWaiting") self.skipWaiting(); });

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const path = url.pathname;
  if (path.endsWith("/lessons/index.json") || path.includes("/examples/") || path.includes("/scenes/")) { e.respondWith(networkFirst(req)); return; }
  if (path.includes("/lessons/")) { e.respondWith(lessonData(req, url)); return; }
  e.respondWith(shellFile(req));
});

/* Page files: network first, so a plain reload shows the latest version whenever the server is reachable;
 * the cached copy (refreshed on every successful load) is used only offline or when the server does not answer. */
async function shellFile(req) {
  const cache = await caches.open(SHELL);
  const key = req.mode === "navigate" ? new URL("index.html", self.registration.scope).href : stripQuery(req.url);
  try {
    const r = await Promise.race([
      fetch(new Request(req.url, { cache: "no-cache" })),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000)),
    ]);
    if (r.ok) await cache.put(key, r.clone());
    return r;
  } catch (err) {
    const r = await cache.match(key, { ignoreSearch: true });
    if (r) return r;
    throw err;
  }
}

async function networkFirst(req) {
  const cache = await caches.open(DATA);
  try {
    const r = await fetch(req, { cache: "no-cache" });
    if (r.ok) await cache.put(stripQuery(req.url), r.clone());
    return r;
  } catch (err) {
    const r = await cache.match(stripQuery(req.url));
    if (r) return r;
    throw err;
  }
}

/* Lesson JSON and audio: cache-first, keyed by full URL (…?v=<hash>), old versions of the same file removed.
 * Audio Range requests are answered from the cached full file, because Safari only plays media that way. */
async function lessonData(req, url) {
  const cache = await caches.open(DATA);
  const key = url.href;
  let full = await cache.match(key);
  if (!full) {
    const r = await fetch(new Request(key, { cache: "no-cache" }));
    if (!r.ok) return r;
    await cache.put(key, r.clone());
    for (const old of await cache.keys()) {
      const u = new URL(old.url);
      if (u.pathname === url.pathname && old.url !== key) await cache.delete(old);
    }
    full = r;
  }
  const range = req.headers.get("range");
  if (!range) return full;
  return rangeOf(full, range);
}

async function rangeOf(resp, range) {
  const buf = await resp.arrayBuffer();
  const size = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  let start = 0, end = size - 1;
  if (m) {
    if (m[1] === "" && m[2] !== "") { start = Math.max(0, size - Number(m[2])); }
    else { start = Number(m[1] || 0); if (m[2] !== "") end = Math.min(size - 1, Number(m[2])); }
  }
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": resp.headers.get("Content-Type") || "audio/mpeg",
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Accept-Ranges": "bytes",
    },
  });
}

function stripQuery(u) { const x = new URL(u); x.search = ""; return x.href; }
