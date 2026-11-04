import { useEffect, useState } from 'react';

/*
 * Favicon engine. For each bookmark it walks a list of sources and keeps the
 * first that really has an icon:
 *
 *   1. A custom favicon the user set (uploaded image or their own URL).
 *   2. The browser's own favicon cache (Chromium `_favicon`). It holds icons
 *      for logged-in and intranet pages (OneDrive, college portals) that no
 *      public service can fetch.
 *   3. Google's favicon service, then DuckDuckGo's.
 *   4. The site itself: icons its page declares (link rel=icon, apple-touch,
 *      web manifest), then /favicon.ico, following redirects so short links
 *      resolve to the real site.
 *   5. Nothing: the caller draws a letter tile.
 *
 * The catch is that every source answers a miss with a placeholder image
 * instead of an error (Chrome's generic globe, Google's 16px globe with a 404
 * status, DuckDuckGo's 48px grey icon with a 404), and <img> happily renders
 * all of them. So hits are judged by HTTP status via fetch (extension pages
 * may read any origin thanks to host_permissions), and the browser cache by
 * comparing pixels against its known default.
 *
 * Downloaded icons are re-encoded as small PNG data URLs and cached in
 * localStorage, so a new tab paints them immediately, even offline.
 */

const CACHE_KEY = 'bookmrk_favicon_cache_v2'; // v2: entries are data URLs
const HIT_TTL = 7 * 24 * 60 * 60 * 1000;
const MISS_TTL = 24 * 60 * 60 * 1000; // retry sooner: the site may get an icon, or get visited

type Entry = { src: string; at: number }; // src '' = no icon anywhere
let cache: Record<string, Entry> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const inflight = new Map<string, Promise<string>>();

function readCache(): Record<string, Entry> {
  if (!cache) {
    try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch { cache = {}; }
  }
  return cache!;
}

function remember(key: string, src: string) {
  readCache()[key] = { src, at: Date.now() };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* quota: in-memory still works */ }
  }, 400);
}

function fresh(entry: Entry | undefined) {
  return !!entry && Date.now() - entry.at < (entry.src ? HIT_TTL : MISS_TTL);
}

/** URLs this app used to generate and save on every bookmark. They mean
 * "auto", not a choice the user made, so the engine re-resolves them. */
export function isAutoFavicon(src?: string | null) {
  return !src?.trim() || src.startsWith('https://www.google.com/s2/favicons');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => (img.naturalWidth ? resolve(img) : reject(new Error('empty image')));
    img.onerror = () => reject(new Error('image failed'));
    img.src = src;
  });
}

function fingerprint(img: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  canvas.getContext('2d')!.drawImage(img, 0, 0, 16, 16);
  return canvas.toDataURL();
}

// --- 2. Browser cache ----------------------------------------------------
function browserCacheUrl(pageUrl: string): string | null {
  const runtime = typeof chrome !== 'undefined' ? chrome.runtime : undefined;
  if (!runtime?.getURL || !runtime.getManifest?.().permissions?.includes('favicon')) return null;
  return `${runtime.getURL('/_favicon/')}?pageUrl=${encodeURIComponent(pageUrl)}&size=64`;
}

// What the browser returns for a page it has never seen: render it once from
// a URL that can't be in anyone's history, and treat any match as a miss.
let defaultIcon: Promise<string> | null = null;
function browserDefaultFingerprint() {
  const probe = browserCacheUrl('https://bookmrk-favicon-probe.invalid/');
  return (defaultIcon ??= probe ? loadImage(probe).then(fingerprint).catch(() => '') : Promise.resolve(''));
}

async function fromBrowserCache(pageUrl: string): Promise<string | null> {
  const src = browserCacheUrl(pageUrl);
  if (!src) return null;
  try {
    const [img, fallback] = await Promise.all([loadImage(src), browserDefaultFingerprint()]);
    return fingerprint(img) !== fallback ? src : null;
  } catch {
    return null;
  }
}

// --- 3. Public services --------------------------------------------------
const TIMEOUT = 8000;

const ICON_PX = 64;

// Decode downloaded bytes and redraw them as a PNG data URL, at most 64px.
// Owning the pixels is what makes the result reliable: sites that forbid
// embedding their images (WhatsApp's Cross-Origin-Resource-Policy) can't
// break a tile, and the cached icon paints instantly and offline.
async function toDataUrl(blob: Blob): Promise<string | null> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImage(objectUrl);
    const side = Math.max(img.naturalWidth, img.naturalHeight) || ICON_PX;
    const size = Math.min(ICON_PX, side); // never upscale a 16px icon into mush
    const scale = size / side;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    canvas.getContext('2d')!.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    return canvas.toDataURL('image/png');
  } catch {
    return null; // not a decodable image
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Download a candidate and keep it only if it is really an icon: a 2xx, not a
 * text or HTML error body (DuckDuckGo answers some misses with an 8-byte text
 * "200"), and bytes that decode. Returns a data URL, null for "not an icon",
 * or undefined when fetch isn't permitted at all (no host permission, e.g.
 * Firefox before the user grants site access).
 */
async function fetchIcon(src: string): Promise<string | null | undefined> {
  let res: Response;
  try {
    res = await fetch(src, { credentials: 'omit', cache: 'force-cache', signal: AbortSignal.timeout(TIMEOUT) });
  } catch (err) {
    return err instanceof DOMException && err.name === 'TimeoutError' ? null : undefined;
  }
  const type = res.headers.get('content-type') || '';
  if (!res.ok || (/text\/|json/i.test(type) && !/svg/i.test(type))) return null;
  try { return await toDataUrl(await res.blob()); } catch { return null; }
}

// Per-host memo: a board of 20 OneDrive links asks each service once.
const byHost = new Map<string, Promise<string | null>>();
function memo(key: string, run: () => Promise<string | null>) {
  if (!byHost.has(key)) byHost.set(key, run());
  return byHost.get(key)!;
}

// Both services answer a miss with a placeholder image and a 404, so only a
// 2xx counts.
function fromServices(host: string): Promise<string | null> {
  return memo(`svc:${host}`, async () => {
    const google = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
    const fromGoogle = await fetchIcon(google);
    if (fromGoogle) return fromGoogle;
    if (fromGoogle === undefined) {
      // Can't read statuses here. Google's miss is always its 16px globe,
      // while a 64px request for a real icon comes back at 32px or more.
      // ponytail: size heuristic drops sites whose only icon is 16px; the fetch path has no such ceiling.
      try { return (await loadImage(google)).naturalWidth > 16 ? google : null; } catch { return null; }
    }
    return (await fetchIcon(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`)) ?? null;
  });
}

// --- 4. The site itself --------------------------------------------------
// Public services miss plenty of real sites (leetcode.com, web.whatsapp.com,
// college portals), and short links like 1drv.ms only make sense after their
// redirect. So ask the site: its declared icons, then /favicon.ico.

/** Icon URLs a page declares, best first. Pure, so it can be checked alone. */
export function iconLinksFromHtml(html: string, pageUrl: string): { icons: string[]; manifest: string | null } {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const base = doc.querySelector('base[href]')?.getAttribute('href');
  const baseUrl = base ? new URL(base, pageUrl).toString() : pageUrl;
  const abs = (href: string) => { try { return new URL(href, baseUrl).toString(); } catch { return null; } };

  const scored: Array<{ url: string; score: number }> = [];
  doc.querySelectorAll('link[rel][href]').forEach((link) => {
    const rel = link.getAttribute('rel')!.toLowerCase().split(/\s+/);
    if (rel.includes('mask-icon')) return; // single-colour stencil, wrong for a tile
    const isTouch = rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed');
    if (!isTouch && !rel.includes('icon')) return;
    const url = abs(link.getAttribute('href')!);
    if (!url) return;
    const sizes = (link.getAttribute('sizes') || '').toLowerCase();
    const largest = Math.max(0, ...sizes.split(/\s+/).map((s) => parseInt(s, 10) || 0));
    const svg = sizes === 'any' || link.getAttribute('type') === 'image/svg+xml' || /\.svg(\?|$)/i.test(url);
    // Prefer crisp: SVG, then the largest declared size; undeclared touch
    // icons are 180px by convention, undeclared plain icons usually 16-32px.
    scored.push({ url, score: svg ? 10000 : largest || (isTouch ? 180 : 32) });
  });
  scored.sort((a, b) => b.score - a.score);

  const manifestHref = doc.querySelector('link[rel~="manifest"][href]')?.getAttribute('href');
  return { icons: [...new Set(scored.map((s) => s.url))], manifest: manifestHref ? abs(manifestHref) : null };
}

async function manifestIcons(manifestUrl: string): Promise<string[]> {
  try {
    const res = await fetch(manifestUrl, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) return [];
    const icons: Array<{ src?: string; sizes?: string; purpose?: string }> = (await res.json()).icons ?? [];
    return icons
      .filter((i) => i.src && !/monochrome/.test(i.purpose ?? ''))
      .map((i) => ({ url: new URL(i.src!, manifestUrl).toString(), size: Math.max(0, ...(i.sizes ?? '').split(/\s+/).map((s) => parseInt(s, 10) || 0)) }))
      .sort((a, b) => b.size - a.size)
      .map((i) => i.url);
  } catch {
    return [];
  }
}

// Page downloads are the expensive step, so at most four run at once.
let running = 0;
const queue: Array<() => void> = [];
async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (running >= 4) await new Promise<void>((go) => queue.push(go));
  running++;
  try { return await task(); } finally { running--; queue.shift()?.(); }
}

async function fromSite(pageUrl: string): Promise<string | null> {
  const start = new URL(pageUrl);
  let finalUrl = start;
  let declared: string[] = [];

  await limited(async () => {
    try {
      const res = await fetch(pageUrl, { credentials: 'omit', redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT) });
      finalUrl = new URL(res.url || pageUrl);
      // Bot walls (403/400) still often ship the page head, so read any HTML.
      if (/text\/html/i.test(res.headers.get('content-type') || '')) {
        const html = (await res.text()).slice(0, 300_000); // icons live in <head>
        const { icons, manifest } = iconLinksFromHtml(html, finalUrl.toString());
        declared = icons.length ? icons : manifest ? await manifestIcons(manifest) : [];
      }
    } catch { /* unreachable or blocked: the root /favicon.ico below may still answer */ }
  });

  for (const src of declared) {
    const icon = await fetchIcon(src);
    if (icon) return icon;
  }

  const origins = [...new Set([finalUrl.origin, start.origin])];
  for (const origin of origins) {
    const hit = await memo(`ico:${origin}`, async () => (await fetchIcon(`${origin}/favicon.ico`)) ?? null);
    if (hit) return hit;
  }
  // A short link (1drv.ms, bit.ly) landed somewhere the services do know.
  return finalUrl.hostname !== start.hostname ? fromServices(finalUrl.hostname) : null;
}

async function resolveFavicon(pageUrl: string): Promise<string> {
  const cached = await fromBrowserCache(pageUrl);
  if (cached) return cached;

  let host = '';
  try { host = new URL(pageUrl).hostname; } catch { return ''; }
  if (!host || !/^https?:/.test(pageUrl)) return '';

  return (await fromServices(host)) ?? (await fromSite(pageUrl)) ?? '';
}

/**
 * The icon to draw for a bookmark: a URL, `null` for "no icon, draw the
 * letter tile", or `undefined` while the first lookup is still running.
 */
export function useFavicon(pageUrl: string, custom?: string | null): string | null | undefined {
  const own = !isAutoFavicon(custom) ? custom!.trim() : null;
  const cached = readCache()[pageUrl];
  const [src, setSrc] = useState<string | null | undefined>(own ?? (fresh(cached) ? cached!.src || null : undefined));

  useEffect(() => {
    if (own) { setSrc(own); return; }
    const entry = readCache()[pageUrl];
    if (fresh(entry)) { setSrc(entry!.src || null); return; }

    let alive = true;
    let job = inflight.get(pageUrl);
    if (!job) {
      job = resolveFavicon(pageUrl).then((found) => { remember(pageUrl, found); inflight.delete(pageUrl); return found; });
      inflight.set(pageUrl, job);
    }
    job.then((found) => { if (alive) setSrc(found || null); });
    return () => { alive = false; };
  }, [pageUrl, own]);

  return src;
}
