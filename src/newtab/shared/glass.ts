import { useEffect, type RefObject } from 'react';
import { useStore } from '../store/useStore';

/*
 * Liquid glass: the rim of a rounded rect bends what's behind it, the centre
 * stays flat. Each pixel in the bezel band gets a lateral shift from Snell's
 * law over a squircle-shaped surface; the shifts are packed into a
 * displacement map and applied through an SVG filter as `backdrop-filter`.
 *
 * Only Chromium accepts url() filters in backdrop-filter. Everywhere else the
 * `.glass` class's plain CSS frost is what shows, so nothing here is required
 * for the UI to work.
 */

const NS = 'http://www.w3.org/2000/svg';
const BEZEL = 22; // px of curved rim, where all the refraction happens
const THICKNESS = 30; // px of glass height; higher bends harder
const IOR = 1.5; // window glass

type UADataNavigator = Navigator & { userAgentData?: { brands?: { brand: string }[] } };
export const glassSupported =
  typeof navigator !== 'undefined' &&
  !!(navigator as UADataNavigator).userAgentData?.brands?.some((b) => /Chromium/i.test(b.brand));

// Surface height at depth t (0 = outer edge, 1 = inner edge of the bezel).
const height = (t: number) => (1 - (1 - t) ** 4) ** 0.25;

function sdRoundRect(px: number, py: number, hw: number, hh: number, r: number) {
  const qx = Math.abs(px) - hw + r;
  const qy = Math.abs(py) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

export function displacementMap(w: number, h: number, radius: number) {
  const W = Math.max(2, Math.round(w));
  const H = Math.max(2, Math.round(h));
  const hw = W / 2;
  const hh = H / 2;
  const r = Math.min(radius, hw, hh);
  const bezel = Math.max(1, Math.min(BEZEL, hw, hh));

  // Shift as a function of depth into the bezel: the ray enters a surface of
  // slope s, bends by Snell's law, and travels sideways through the glass.
  const N = 128;
  const shift = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const a = Math.max(0, i / N - 1 / N);
    const b = Math.min(1, i / N + 1 / N);
    const slope = Math.min(40, ((height(b) - height(a)) / (b - a)) * (THICKNESS / bezel));
    const t1 = Math.atan(slope);
    const t2 = Math.asin(Math.sin(t1) / IOR);
    shift[i] = Math.tan(t1 - t2) * THICKNESS * height(i / N);
  }
  const max = Math.max(1e-4, ...shift);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const d = img.data;
  d.fill(128); // 128 = no displacement; alpha fixed to 255 below

  for (let y = 0; y < H; y++) {
    const py = y + 0.5 - hh;
    for (let x = 0; x < W; x++) {
      const j = (y * W + x) * 4;
      d[j + 3] = 255;
      const px = x + 0.5 - hw;
      const depth = -sdRoundRect(px, py, hw, hh, r);
      if (depth <= 0 || depth >= bezel) continue;
      // Outward normal from the distance field's gradient.
      let gx = sdRoundRect(px + 0.5, py, hw, hh, r) - sdRoundRect(px - 0.5, py, hw, hh, r);
      let gy = sdRoundRect(px, py + 0.5, hw, hh, r) - sdRoundRect(px, py - 0.5, hw, hh, r);
      const len = Math.hypot(gx, gy) || 1;
      gx /= len;
      gy /= len;
      const m = shift[Math.floor((depth / bezel) * N)] / max;
      d[j] = 128 + Math.round(-gx * m * 127); // sample from further inside
      d[j + 1] = 128 + Math.round(-gy * m * 127);
    }
  }
  ctx.putImageData(img, 0, 0);
  // feDisplacementMap moves by scale * (C - 0.5) and C spans ±127/255.
  return { url: canvas.toDataURL(), scale: (max * 2 * 255) / 254, W, H };
}

let defs: SVGDefsElement | null = null;
let uid = 0;

function svgEl(tag: string, attrs: Record<string, string | number>) {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  return n;
}

function getDefs() {
  if (!defs) {
    const svg = svgEl('svg', { width: 0, height: 0, 'aria-hidden': 'true' });
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    defs = svgEl('defs', {}) as SVGDefsElement;
    svg.appendChild(defs);
    document.body.appendChild(svg);
  }
  return defs;
}

// Refract first, then frost: blurring first would leave nothing to bend.
function attachGlass(el: HTMLElement, frost: number) {
  let filter: Element | null = null;
  let size = '';
  let raf = 0;

  const render = () => {
    raf = 0;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    const sig = `${w}x${h}x${radius}`;
    if (!w || !h || sig === size) return;
    size = sig;

    const map = displacementMap(w, h, radius);
    const id = `glass${++uid}`; // a fresh id makes Chrome re-resolve url()
    const f = svgEl('filter', {
      id, x: 0, y: 0, width: map.W, height: map.H,
      filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse',
      'color-interpolation-filters': 'sRGB',
    });
    f.append(
      svgEl('feImage', { href: map.url, x: 0, y: 0, width: map.W, height: map.H, preserveAspectRatio: 'none', result: 'map' }),
      svgEl('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: map.scale, xChannelSelector: 'R', yChannelSelector: 'G', result: 'bent' }),
      svgEl('feGaussianBlur', { in: 'bent', stdDeviation: frost, edgeMode: 'duplicate', result: 'frost' }),
      svgEl('feColorMatrix', { in: 'frost', type: 'saturate', values: 1.5 }),
    );
    if (filter) filter.replaceWith(f);
    else getDefs().appendChild(f);
    filter = f;
    // The leading CSS function is required: without it Chromium hands the SVG
    // filter a backdrop whose dark pixels arrive transparent. The trailing var
    // is the per-colour-mode dimming from components.css, so a mode switch
    // re-tunes every surface without rebuilding the map.
    el.style.backdropFilter = `blur(0px) url(#${id}) var(--glass-backdrop)`;
  };

  const ro = new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(render); });
  ro.observe(el);
  render();

  return () => {
    ro.disconnect();
    cancelAnimationFrame(raf);
    filter?.remove();
    el.style.backdropFilter = '';
  };
}

/** The Glass theme is glass everywhere (it brings its own backdrop when there
 * is no wallpaper). Other themes go glass only over a wallpaper, since a flat
 * colour leaves nothing to bend; NeoBrutalist opts out, flat is its point. */
export function useWallpaperGlass() {
  return useStore((s) => {
    const theme = s.data?.settings?.themeMode;
    return theme === 'glass' || (s.data?.background?.type === 'image' && theme !== 'neobrutalist');
  });
}

/** Upgrades a `.glass` element to refracting glass while `enabled`. Never set
 * `backdropFilter` in that element's React style: this owns it. */
export function useLiquidGlass(ref: RefObject<HTMLElement | null>, enabled: boolean, frost = 6) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || !glassSupported) return;
    return attachGlass(el, frost);
  }, [ref, enabled, frost]);
}
