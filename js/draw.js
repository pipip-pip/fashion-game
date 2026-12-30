/*
  Prêtty: SVG drawing
  ==========================
  TE_Draw.garment(g, { mode: 'form' | 'hanger', cls }) returns an SVG string.

  Each garment is built from layered parts:
    form or hanger > sleeves > body > collar > pocket flaps > lapels
    each part: flat colour > print (clipped, tilted on sleeves) > fabric texture > shading
      > soft drape (blurred shadow and highlight strokes) > creases and seams > outline
    outlines and seams are a deeper shade of the garment's colour, not black
    then stains and fades > tears (cut through by a mask) > trims > neckline trims
  The neckline is cut with an SVG mask, so the form or hanger shows through.

  Drawing coordinates: the viewBox is 200 x 265 and the centre line is x = 100.
  Shapes are written as right-hand half outlines (x = offset from centre) and mirrored.
*/
var TE_Draw = (function () {
  'use strict';
  const D = TE_DATA;
  const INK = '#1f2340';
  const DARK = '#2b1a14';        // warm near-black for garment outlines and print ink
  const FORM = '#f1e8d8';
  const FORM_SHADE = '#e2d6c2';
  const FORM_LINE = '#a6957d';
  const WOOD = '#8a6446';
  const METAL = '#a7a9ae';
  const C = 100;
  let uid = 0;

  const byId = (list, id) => { for (const x of list) if (x.id === id) return x; return null; };
  const opt = (g, id) => byId(D.options[g], id) || D.options[g][0];
  const typeOf = id => byId(D.types, id) || D.types[0];
  const r1 = v => Math.round(v * 10) / 10;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* --------------------------------------------------------------- colour */
  function rgb(h) {
    h = String(h || '#888').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function hex(r, g, b) {
    return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  }
  function mix(a, b, t) { const A = rgb(a), B = rgb(b); return hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); }
  function lum(h) { const c = rgb(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
  function inkFor(base) { return lum(base) > 0.58 ? mix(base, '#3f2418', 0.88) : mix(base, '#fffaf0', 0.85); }
  function accentFor(base) { return lum(base) > 0.58 ? '#c97b86' : '#e2bd62'; }
  // Outlines are a deeper shade of the garment's own colour, like a fashion illustration.
  function lineFor(base) { return lum(base) > 0.3 ? mix(base, DARK, 0.62) : mix(base, '#000', 0.55); }
  // Seams and topstitching: darker on light cloth, lighter on very dark cloth so they still show.
  function detailFor(base) { return lum(base) < 0.22 ? mix(base, '#fff', 0.3) : lineFor(base); }
  function hash(seed, k) { const x = Math.sin((seed * 9301 + k * 49297 + 0.5) * 233.28) * 43758.5453; return x - Math.floor(x); }

  /* ----------------------------------------------------------------- paths */
  const P = (x, y, sign) => r1(C + sign * x) + ' ' + r1(y);
  const A = (x, y) => P(x, y, 1);
  const endPt = s => s.slice(-2);
  function sidePath(segs, sign) {
    let d = 'M' + P(segs[0][0], segs[0][1], sign);
    for (let i = 1; i < segs.length; i++) {
      const s = segs[i];
      d += s[0] === 'L' ? ' L' + P(s[1], s[2], sign) : ' Q' + P(s[1], s[2], sign) + ' ' + P(s[3], s[4], sign);
    }
    return d + ' Z';
  }
  function symPath(segs, join) {
    let d = 'M' + A(segs[0][0], segs[0][1]);
    for (let i = 1; i < segs.length; i++) {
      const s = segs[i];
      d += s[0] === 'L' ? ' L' + A(s[1], s[2]) : ' Q' + A(s[1], s[2]) + ' ' + A(s[3], s[4]);
    }
    const last = endPt(segs[segs.length - 1]);
    d += ' L' + P(last[0], last[1], -1);
    for (let i = segs.length - 1; i >= 1; i--) {
      const s = segs[i], prev = endPt(segs[i - 1]);
      d += s[0] === 'L' ? ' L' + P(prev[0], prev[1], -1) : ' Q' + P(s[1], s[2], -1) + ' ' + P(prev[0], prev[1], -1);
    }
    if (join) d += ' Q' + A(join[0], join[1]) + ' ' + A(segs[0][0], segs[0][1]);
    return d + ' Z';
  }
  function quadPts(p0, c, p1, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
      out.push([a * p0[0] + b * c[0] + d * p1[0], a * p0[1] + b * c[1] + d * p1[1]]);
    }
    return out;
  }
  function polyPts(pts, step) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) out.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]);
    }
    return out;
  }
  function widthAt(rows, y) {
    if (y <= rows[0][0]) return rows[0][1];
    for (let i = 1; i < rows.length; i++) {
      if (y <= rows[i][0]) {
        const a = rows[i - 1], b = rows[i];
        return a[1] + (b[1] - a[1]) * ((y - a[0]) / ((b[0] - a[0]) || 1));
      }
    }
    return rows[rows.length - 1][1];
  }
  function hemY(h, x) {
    const cx = (h.x1 + h.x2) / 2, half = (h.x2 - h.x1) / 2 || 1, t = (x - cx) / half;
    return h.y + h.sag * (1 - t * t);
  }

  /* ---------------------------------------------------------------- shapes */
  const LI = { short: 0, mid: 1, long: 2 };
  const SLEEVE_W = { fitted: 0.85, relaxed: 1, oversized: 1.3 };

  // A soft fold line, mirrored on both sides (or only on the sides given): quadratic from (x1,y1) via (cx,cy) to (x2,y2).
  function fold(x1, y1, cx, cy, x2, y2, sides) {
    return (sides || [1, -1]).map(s => `M${P(x1, y1, s)} Q${P(cx, cy, s)} ${P(x2, y2, s)}`).join(' ');
  }
  // A garment part. shade/light are blurred drape strokes, creases are fine fold lines, lines are seams.
  // tilt (-1, 0, 1) angles the print to follow a sleeve.
  function part(d, role, tilt) { return { d, role, tilt: tilt || 0, shade: [], light: [], creases: [], lines: [] }; }

  function upperFrame(g) {
    const over = g.fit === 'oversized';
    const sx = (g.type === 'jacket' ? 43 : 40) * (over ? 1.1 : 1);
    return { sx, sy: over ? 57 : 54, ux: sx - 6, uy: over ? 94 : 86 };
  }

  function neckline(g) {
    const j = g.type === 'jacket';
    switch (g.neckline) {
      case 'v': {
        const b = j ? 100 : 78;
        return { cut: `M${A(-13, 8)} L${A(-13, 46)} L${A(0, b)} L${A(13, 46)} L${A(13, 8)} Z`,
          edge: `M${A(-13, 46)} L${A(0, b)} L${A(13, 46)}`, bottom: b, pts: polyPts([[-13, 46], [0, b], [13, 46]], 5) };
      }
      case 'square': {
        const b = j ? 80 : 68;
        return { cut: `M${A(-16, 8)} L${A(-16, b)} L${A(16, b)} L${A(16, 8)} Z`,
          edge: `M${A(-16, 46)} L${A(-16, b)} L${A(16, b)} L${A(16, 46)}`, bottom: b, pts: polyPts([[-16, 47], [-16, b], [16, b], [16, 47]], 5) };
      }
      case 'boat':
        return { cut: `M${A(-31, 8)} L${A(-31, 50)} Q${A(0, 62)} ${A(31, 50)} L${A(31, 8)} Z`,
          edge: `M${A(-31, 50)} Q${A(0, 62)} ${A(31, 50)}`, bottom: 56, pts: quadPts([-31, 50], [0, 62], [31, 50], 12) };
      case 'high':
        return { cut: '', edge: '', bottom: 50, collar: `M${A(-11, 33)} Q${A(0, 36.5)} ${A(11, 33)} L${A(13, 47)} Q${A(0, 50)} ${A(-13, 47)} Z`,
          pts: quadPts([-11, 33], [0, 36.5], [11, 33], 6) };
      default: {
        const b = j ? 68 : 58, cy = 2 * b - 46;
        return { cut: `M${A(-13, 8)} L${A(-13, 46)} Q${A(0, cy)} ${A(13, 46)} L${A(13, 8)} Z`,
          edge: `M${A(-13, 46)} Q${A(0, cy)} ${A(13, 46)}`, bottom: b, pts: quadPts([-13, 46], [0, cy], [13, 46], 8) };
      }
    }
  }

  function sleeveSegs(kind, u, w) {
    const { sx, sy, ux, uy } = u;
    switch (kind) {
      case 'short': return [[sx - 2, sy - 1], ['Q', sx + 10, sy, sx + 16 * w, sy + 27], ['L', sx + 4 * w, uy + 7], ['L', ux, uy]];
      case 'long': return [[sx - 2, sy - 1], ['Q', sx + 12, sy + 2, sx + 19 * w, sy + 60], ['L', sx + 23 * w, sy + 98], ['L', sx + 11 * w, sy + 100], ['L', sx + 3, uy + 30], ['L', ux, uy]];
      case 'puff': return [[sx - 4, sy - 1], ['Q', sx + 31 * w, sy - 21, sx + 28 * w, sy + 16], ['Q', sx + 26 * w, sy + 33, sx + 12 * w, uy + 5], ['L', sx + 1, uy + 5], ['L', ux, uy]];
      case 'bell': return [[sx - 2, sy - 1], ['Q', sx + 10, sy + 2, sx + 15 * w, sy + 50], ['L', sx + 34 * w, sy + 96], ['Q', sx + 22 * w, sy + 106, sx + 5 * w, sy + 98], ['L', sx + 3, uy + 24], ['L', ux, uy]];
      default: return null;
    }
  }
  function sleeveCuff(kind, u, w, s) {
    const { sx, sy, uy } = u;
    if (kind === 'puff') return `M${P(sx + 12 * w, uy + 1.5, s)} L${P(sx + 1, uy + 1.5, s)}`;
    if (kind === 'long') return `M${P(sx + 21.5 * w, sy + 91, s)} L${P(sx + 9.5 * w, sy + 93, s)}`;
    return '';
  }
  function sleeveFolds(kind, u, w, s) {
    const { sx, sy, uy } = u;
    const f = (a, b, c, d, e, h) => `M${P(a, b, s)} Q${P(c, d, s)} ${P(e, h, s)}`;
    switch (kind) {
      case 'short': return {
        shade: f(sx + 3, uy - 4, sx + 9 * w, sy + 22, sx + 11 * w, uy + 6),
        light: f(sx + 2, sy + 3, sx + 9 * w, sy + 6, sx + 13 * w, sy + 18),
        creases: f(sx + 3, sy + 9, sx + 7 * w, sy + 15, sx + 9 * w, sy + 23) };
      case 'long': return {
        shade: f(sx + 9 * w, sy + 12, sx + 16 * w, sy + 50, sx + 19 * w, sy + 94),
        light: f(sx + 3, sy + 4, sx + 11 * w, sy + 30, sx + 14 * w, sy + 92),
        creases: f(sx + 5 * w, sy + 54, sx + 11 * w, sy + 61, sx + 18 * w, sy + 57) + ' ' + f(sx + 6 * w, sy + 64, sx + 12 * w, sy + 69, sx + 19 * w, sy + 66) +
          ' ' + f(sx + 12 * w, sy + 84, sx + 16 * w, sy + 87, sx + 21 * w, sy + 85) };
      case 'puff': return {
        shade: f(sx + 3, uy - 2, sx + 16 * w, uy + 3, sx + 24 * w, sy + 18),
        light: f(sx + 6 * w, sy - 4, sx + 16 * w, sy - 9, sx + 22 * w, sy + 4),
        creases: f(sx + 1, sy + 3, sx + 6 * w, sy - 2, sx + 12 * w, sy - 7) + ' ' + f(sx + 2, sy + 6, sx + 10 * w, sy + 4, sx + 18 * w, sy + 4) +
          ' ' + f(sx + 2, sy + 9, sx + 9 * w, sy + 12, sx + 15 * w, sy + 18) + ' ' + f(sx + 8 * w, uy + 1, sx + 12 * w, sy + 22, sx + 18 * w, sy + 22) +
          ' ' + f(sx + 4 * w, uy + 1, sx + 6 * w, sy + 24, sx + 10 * w, sy + 22) };
      case 'bell': return {
        shade: f(sx + 12 * w, sy + 40, sx + 19 * w, sy + 70, sx + 26 * w, sy + 98),
        light: f(sx + 6, sy + 20, sx + 10 * w, sy + 60, sx + 14 * w, sy + 100),
        creases: f(sx + 12 * w, sy + 58, sx + 16 * w, sy + 80, sx + 21 * w, sy + 101) + ' ' + f(sx + 8 * w, sy + 68, sx + 9 * w, sy + 86, sx + 11 * w, sy + 101) };
      default: return null;
    }
  }

  // Drape for anything with a waist and a free-hanging hem (dress skirts and skirts).
  function skirtDrape(p, y1, y2, wx, hx, fit) {
    const my = (y1 + y2) / 2, h = y2 - y1;
    p.shade.push(fold(wx * 0.92, y1, hx * 0.8, my, hx * 0.96, y2));
    if (fit === 'fitted') {
      p.light.push(fold(wx * 0.45, y1 + 2, wx * 0.5, my, hx * 0.5, y2));
      return;
    }
    p.shade.push(fold(wx * 0.3, y1 + 4, hx * 0.24, my, hx * 0.38, y2 + 2));
    p.light.push(fold(wx * 0.58, y1 + 4, hx * 0.5, my, hx * 0.64, y2));
    p.light.push(`M${A(0, y1 + 6)} L${A(0, y2)}`);
    [0.33, 0.72].forEach(f => p.creases.push(fold(wx * f + 2, y1 + h * 0.18, hx * f * 0.85, y1 + h * 0.6, hx * f * 0.95, y2 - 2)));
    if (fit === 'oversized') p.creases.push(fold(wx * 0.15, y1 + h * 0.35, hx * 0.12, y1 + h * 0.7, hx * 0.18, y2));
  }

  function buildShape(g) {
    const t = g.type, fit = g.fit || 'relaxed', li = LI[g.length] == null ? 1 : LI[g.length];
    const loose = fit !== 'fitted';
    const sh = { parts: [], hems: [], rows: [], yr: [0, 0], front: null, neck: null, lapels: [], flaps: [], waist: null, type: t };
    let body;
    if (t === 'top' || t === 'dress' || t === 'jacket') {
      const u = upperFrame(g);
      sh.u = u;
      sh.neck = neckline(g);
      const w = SLEEVE_W[fit] * (t === 'jacket' ? 1.1 : 1);
      const segs = sleeveSegs(g.sleeves, u, w);
      if (segs) {
        [1, -1].forEach(s => {
          const p = part(sidePath(segs, s), 'sleeve', s);
          const f = sleeveFolds(g.sleeves, u, w, s);
          if (f) { p.shade.push(f.shade); p.light.push(f.light); p.creases.push(f.creases); }
          const cuff = sleeveCuff(g.sleeves, u, w, s);
          if (cuff) p.lines.push(cuff);
          sh.parts.push(p);
        });
      }
      const nb = sh.neck.bottom;
      if (t === 'top') {
        const hy = [118, 140, 165][li];
        const hx = { fitted: [27, 31, 35], relaxed: [35, 37, 40], oversized: [46, 48, 50] }[fit][li];
        const wc = fit === 'fitted' ? 23 : u.ux - 2;
        body = part(symPath([[13, 46], ['L', u.sx, u.sy], ['L', u.ux, u.uy], ['Q', wc, (u.uy + hy) / 2 + 6, hx, hy], ['Q', hx * 0.5, hy + 3, 0, hy + 3]], [0, 52]), 'body');
        sh.hems.push({ x1: -hx, x2: hx, y: hy, sag: 3 });
        sh.rows = [[50, u.sx - 8], [u.uy, u.ux], [hy, hx]];
        sh.yr = [nb + 10, hy - 8];
        sh.front = { y1: nb + 8, y2: hy - 8, step: 12 };
        body.shade.push(fold(u.ux - 3, u.uy, wc - 2, (u.uy + hy) / 2, hx - 5, hy));
        body.light.push(fold(u.ux - 13, u.uy - 6, wc - 12, (u.uy + hy) / 2, hx - 15, hy));
        if (loose) {
          body.creases.push(fold(u.ux - 1, u.uy + 5, u.ux - 7, u.uy + 12, u.ux - 16, u.uy + 13));
          if (li) body.shade.push(fold(7, nb + 12, 9, (u.uy + hy) / 2, 13, hy));
        } else if (hy > 125) {
          body.creases.push(fold(17, u.uy + 2, 18, u.uy + 14, 17, Math.min(hy - 6, u.uy + 32)));
        }
        if (g.neckline === 'v' && g.trim === 'buttons') {
          [1, -1].forEach(s => sh.lapels.push(`M${P(13, 45, s)} L${P(25, 56, s)} L${P(18, 65, s)} L${P(3, 75, s)} Z`));
        }
        const wy = Math.min(u.uy + 26, hy - 9);
        sh.waist = { y: wy, hw: widthAt(sh.rows, wy) };
      } else if (t === 'dress') {
        const hy = [180, 212, 244][li];
        const wx = { fitted: 25, relaxed: 30, oversized: 40 }[fit];
        const hx = { fitted: [36, 40, 44], relaxed: [46, 54, 62], oversized: [56, 66, 76] }[fit][li];
        body = part(symPath([[13, 46], ['L', u.sx, u.sy], ['L', u.ux, u.uy], ['Q', u.ux - 3, 106, wx, 118], ['Q', wx + (hx - wx) * 0.25, (118 + hy) / 2, hx, hy], ['Q', hx * 0.5, hy + 5, 0, hy + 5]], [0, 52]), 'body');
        if (fit !== 'oversized') body.lines.push(`M${A(-wx, 118)} Q${A(0, 121)} ${A(wx, 118)}`);
        sh.hems.push({ x1: -hx, x2: hx, y: hy, sag: 5 });
        sh.rows = [[50, u.sx - 8], [u.uy, u.ux], [118, wx], [hy, hx]];
        sh.yr = [nb + 10, hy - 12];
        sh.front = { y1: nb + 8, y2: 112, step: 11 };
        body.shade.push(fold(u.ux - 3, u.uy, wx + 1, 104, wx - 1, 117));
        body.light.push(fold(u.ux - 13, u.uy - 6, wx - 9, 104, wx - 9, 116));
        if (fit === 'fitted') body.creases.push(fold(15, u.uy + 4, 16, 104, 15, 116));
        skirtDrape(body, 121, hy, wx, hx, fit);
        sh.waist = { y: 118, hw: wx };
      } else {
        const hy = [126, 152, 200][li];
        const hx = { fitted: [33, 37, 42], relaxed: [40, 43, 48], oversized: [50, 53, 58] }[fit][li];
        body = part(symPath([[12, 45], ['L', u.sx, u.sy], ['L', u.ux, u.uy], ['Q', u.ux - 2, (u.uy + hy) / 2, hx, hy], ['Q', hx * 0.5, hy + 2, 0, hy + 2]], [0, 50]), 'body');
        body.lines.push(`M${A(0, nb)} L${A(0, hy + 2)}`);
        body.shade.push(fold(u.ux - 3, u.uy, u.ux - 3, (u.uy + hy) / 2, hx - 5, hy));
        body.light.push(fold(u.ux - 13, u.uy - 6, u.ux - 14, (u.uy + hy) / 2, hx - 15, hy));
        body.shade.push(`M${A(2, nb)} L${A(2, hy)}`);
        if (loose && li === 2) {
          body.creases.push(fold(20, 128, 22, 165, 24, hy - 2), fold(33, 135, 37, 170, 40, hy - 2));
          body.shade.push(fold(26, 130, 29, 165, 31, hy));
        }
        if (g.neckline === 'v') {
          const b = nb;
          [1, -1].forEach(s => sh.lapels.push(`M${P(13, 46, s)} L${P(27, 53, s)} L${P(25, 59, s)} L${P(35, 64, s)} L${P(2, b - 2, s)} Z`));
        }
        if (li >= 1) {
          const py = li === 2 ? 152 : hy - 27;
          [1, -1].forEach(s => sh.flaps.push(`M${P(13, py, s)} L${P(34, py - 1.5, s)} L${P(34.5, py + 7, s)} L${P(13.5, py + 8, s)} Z`));
        }
        sh.hems.push({ x1: -hx, x2: hx, y: hy, sag: 2 });
        sh.rows = [[50, u.sx - 8], [u.uy, u.ux], [hy, hx]];
        sh.yr = [Math.min(nb + 10, hy - 20), hy - 8];
        sh.front = { y1: nb + 4, y2: hy - 12, step: 15, x: 4 };
        const wy = li === 0 ? hy - 10 : 116;
        sh.waist = { y: wy, hw: widthAt(sh.rows, wy) };
      }
      sh.parts.push(body);
      if (sh.neck.collar) sh.parts.push(part(sh.neck.collar, 'collar'));
    } else if (t === 'skirt') {
      const hy = [165, 200, 240][li];
      const wx = { fitted: 27, relaxed: 29, oversized: 31 }[fit];
      const hx = { fitted: [33, 35, 37], relaxed: [44, 52, 60], oversized: [54, 66, 78] }[fit][li];
      body = part(symPath([[0, 114], ['L', wx, 114], ['L', wx + 0.6, 123], ['Q', wx + (hx - wx) * 0.2, (123 + hy) / 2, hx, hy], ['Q', hx * 0.5, hy + 4, 0, hy + 4]]), 'body');
      body.lines.push(`M${A(-wx - 0.6, 123)} L${A(wx + 0.6, 123)}`);
      if (loose) body.creases.push(fold(9, 123, 9.5, 129, 11, 136), fold(19, 123, 20, 130, 22, 138));
      skirtDrape(body, 123, hy, wx, hx, fit);
      sh.parts.push(body);
      sh.hems.push({ x1: -hx, x2: hx, y: hy, sag: 4 });
      sh.rows = [[123, wx], [hy, hx]];
      sh.yr = [130, hy - 8];
      sh.front = { y1: 130, y2: hy - 12, step: 13 };
      sh.waist = { y: 118.5, hw: wx };
    } else {
      // High-waisted, pleated trousers: wide legs that fall straight to the hem with a crease down each leg.
      const W0 = 112, WB = 121, wx = 29;
      const hy = [174, 220, 250][li];
      const hip = { fitted: 33, relaxed: 36, oversized: 40 }[fit];
      // [outer, inner] x at the hem; wide legs hang close together, so they share a seam line
      let leg = { fitted: [27, 6], relaxed: [42, 0.6], oversized: [50, 0.3] }[fit];
      if (li === 0) leg = [hip + (fit === 'oversized' ? 10 : fit === 'relaxed' ? 7 : 3), fit === 'fitted' ? 3 : 0.6];
      const crotch = li === 0 ? 158 : 162;
      const lc = (leg[0] + leg[1]) / 2;
      body = part(symPath([[0, W0], ['L', wx, W0], ['L', wx + 0.6, WB], ['Q', hip, 130, hip, 148], ['L', leg[0], hy], ['Q', lc, hy + 3, leg[1], hy], ['L', leg[1] < 2 ? 0.3 : 2.5, crotch]]), 'body');
      body.lines.push(`M${A(-wx - 0.6, WB)} L${A(wx + 0.6, WB)}`, `M${A(3, WB)} L${A(3, 145)} Q${A(3, 151)} ${A(0, 153)}`);
      [13, 26].forEach(x => body.lines.push(`M${A(x, W0)} L${A(x, WB + 1.5)} M${A(-x, W0)} L${A(-x, WB + 1.5)}`));
      body.lines.push(fold(wx - 8, WB, wx - 2, 130, hip - 1, 140));
      body.creases.push(fold(9, WB, 9.5, 130, 10, 142), fold(16, WB, 16.5, 128, 17.5, 136));
      body.creases.push(fold(10, 142, (10 + lc) / 2, (142 + hy) / 2, lc, hy - 1));
      body.light.push(fold(12, 146, (12 + lc) / 2 + 2, (146 + hy) / 2, lc + 2.5, hy - 2));
      body.shade.push(fold(leg[1] + 2, crotch + 4, leg[1] + 3, (crotch + hy) / 2, leg[1] + 4, hy));
      body.shade.push(fold(hip - 3, 150, leg[0] - 3, (150 + hy) / 2, leg[0] - 4, hy));
      if (li > 0) {
        body.creases.push(fold(lc - 8, hy - 13, lc - 1, hy - 7, lc + 6, hy - 12), fold(lc - 6, hy - 22, lc + 1, hy - 18, lc + 7, hy - 22));
        if (fit === 'oversized') body.creases.push(fold(lc + 10, 160, lc + 12, (160 + hy) / 2, lc + 14, hy - 2));
      }
      if (leg[1] < 2) body.lines.push(`M${A(0, crotch)} L${A(0, hy + 1)}`);
      sh.parts.push(body);
      sh.hems.push({ x1: -leg[0], x2: -leg[1], y: hy, sag: 3 }, { x1: leg[1], x2: leg[0], y: hy, sag: 3 });
      sh.rows = [[WB, 30], [150, hip - 1]];
      sh.yr = [128, 150];
      sh.front = { y1: 116.5, y2: 116.5, step: 10 };
      sh.waist = { y: 116.5, hw: wx };
    }
    return sh;
  }

  /* -------------------------------------------------------------- patterns */
  function colorHex(id) { const c = byId(D.options.color, id); return c ? c.hex : ''; }

  // rot angles the print (used on sleeves so it follows the arm)
  function printPattern(pid, kind, base, ink, grid, rot) {
    const acc = accentFor(base);
    const tf = rot ? ` patternTransform="rotate(${rot})"` : '';
    const open = (w, extra) => `<pattern id="${pid}" width="${w}" height="${w}" patternUnits="userSpaceOnUse"${extra || tf}>`;
    switch (kind) {
      case 'stripes': return open(9) + `<rect x="3" width="2.6" height="9" fill="${ink}" opacity=".85"/></pattern>`;
      case 'dots': return open(11) + `<circle cx="2.75" cy="2.75" r="1.5" fill="${ink}"/><circle cx="8.25" cy="8.25" r="1.5" fill="${ink}"/></pattern>`;
      // gingham: half-tone bands, solid where they cross
      case 'check': return open(10) + `<rect width="5" height="10" fill="${ink}" opacity=".42"/><rect width="10" height="5" fill="${ink}" opacity=".42"/><rect width="5" height="5" fill="${ink}" opacity=".85"/></pattern>`;
      case 'floral': {
        const flower = (x, y, r) => {
          let s = '';
          for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; s += `<ellipse cx="${r1(x + Math.cos(a) * r)}" cy="${r1(y + Math.sin(a) * r)}" rx="${r1(r * 0.75)}" ry="${r1(r * 0.55)}" transform="rotate(${Math.round(a * 57.3)} ${r1(x + Math.cos(a) * r)} ${r1(y + Math.sin(a) * r)})" fill="${ink}" opacity=".9"/>`; }
          return s + `<circle cx="${x}" cy="${y}" r="${r1(r * 0.45)}" fill="${acc}"/>`;
        };
        return open(26, ` patternTransform="${rot ? `rotate(${rot}) ` : ''}scale(.75)"`) +
          `<path d="M14 9 q3 -4 6 -3 M5 17 q-2 4 1 6" stroke="#6f8f62" stroke-width="1" fill="none" opacity=".8"/>` +
          `<ellipse cx="19" cy="5" rx="3" ry="1.2" transform="rotate(-30 19 5)" fill="#6f8f62" opacity=".8"/><ellipse cx="4" cy="22" rx="2.8" ry="1.1" transform="rotate(60 4 22)" fill="#6f8f62" opacity=".8"/>${flower(9, 9, 3)}${flower(20, 19, 2.2)}</pattern>`;
      }
      case 'custom': {
        let cells = '';
        (grid || []).forEach((c, i) => {
          const h = colorHex(c);
          if (h) cells += `<rect x="${(i % 8) * 3.5}" y="${Math.floor(i / 8) * 3.5}" width="3.6" height="3.6" fill="${h}"/>`;
        });
        return open(28) + cells + '</pattern>';
      }
      default: return '';
    }
  }
  function texturePattern(tid, tex) {
    switch (tex) {
      case 'twill': return `<pattern id="${tid}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="4" height="1.3" fill="#fff" opacity=".12"/></pattern>`;
      case 'slub': return `<pattern id="${tid}" width="24" height="6" patternUnits="userSpaceOnUse"><path d="M0 1.5H9M13 1.5H22M4 4.5H16" stroke="#fff" stroke-opacity=".16" stroke-width=".6"/><path d="M17 4.5H24" stroke="#000" stroke-opacity=".08" stroke-width=".6"/></pattern>`;
      case 'speckle': return `<pattern id="${tid}" width="9" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><circle cx="1.5" cy="2" r=".5" fill="#fff" opacity=".1"/><circle cx="6.3" cy="5.2" r=".45" fill="#000" opacity=".1"/><circle cx="4.6" cy="0.8" r=".35" fill="#fff" opacity=".08"/><circle cx="8" cy="3" r=".35" fill="#000" opacity=".08"/></pattern>`;
      case 'pile': return `<pattern id="${tid}" width="2.5" height="2.5" patternUnits="userSpaceOnUse"><rect width="1.2" height="2.5" fill="#000" opacity=".06"/></pattern>`;
      case 'sheen': return '';
      default: return `<pattern id="${tid}" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0L3 3" stroke="#000" stroke-opacity=".04" stroke-width=".5"/></pattern>`;
    }
  }
  function shadingDefs(id, fab) {
    const depth = fab.depth == null ? 0.2 : fab.depth, sheen = fab.sheen || 0;
    const pc = v => r1(v * 100) / 100;
    let s = `<linearGradient id="${id}s" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="160" y2="0">` +
      `<stop offset="0" stop-color="#000" stop-opacity="${pc(depth * 0.7)}"/>` +
      `<stop offset=".3" stop-color="#fff" stop-opacity="${pc(0.08 + sheen * 0.2)}"/>` +
      `<stop offset=".55" stop-color="#fff" stop-opacity="0"/>` +
      `<stop offset="1" stop-color="#000" stop-opacity="${pc(depth * 0.95)}"/></linearGradient>`;
    if (sheen > 0.3) {
      s += `<linearGradient id="${id}h" gradientUnits="userSpaceOnUse" x1="50" y1="40" x2="150" y2="230">` +
        `<stop offset=".28" stop-color="#fff" stop-opacity="0"/><stop offset=".37" stop-color="#fff" stop-opacity="${pc(sheen * 0.34)}"/>` +
        `<stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset=".62" stop-color="#fff" stop-opacity="0"/>` +
        `<stop offset=".68" stop-color="#fff" stop-opacity="${pc(sheen * 0.2)}"/><stop offset=".74" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
    }
    if (fab.texture === 'pile') {
      s += `<radialGradient id="${id}v" gradientUnits="userSpaceOnUse" cx="96" cy="110" r="105"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></radialGradient>`;
    }
    s += `<radialGradient id="${id}f"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
    s += `<filter id="${id}b" filterUnits="userSpaceOnUse" x="-20" y="-20" width="240" height="320"><feGaussianBlur stdDeviation="2.6"/></filter>`;
    return s;
  }

  /* ------------------------------------------------------------------ flaws */
  function flawSpot(sh, f, i) {
    const a = hash(f.seed, i + 1), b = hash(f.seed, i + 7);
    const y = sh.yr[0] + a * Math.max(4, sh.yr[1] - sh.yr[0]);
    const hw = widthAt(sh.rows, y) * 0.5;
    return [(b * 2 - 1) * hw, y];
  }
  function blob(cx, cy, r, seed) {
    const pts = [];
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2, rr = r * (0.7 + hash(seed, i + 20) * 0.6);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.85]);
    }
    let d = 'M' + r1((pts[0][0] + pts[8][0]) / 2) + ' ' + r1((pts[0][1] + pts[8][1]) / 2);
    for (let i = 0; i < 9; i++) {
      const p = pts[i], q = pts[(i + 1) % 9];
      d += ` Q${r1(p[0])} ${r1(p[1])} ${r1((p[0] + q[0]) / 2)} ${r1((p[1] + q[1]) / 2)}`;
    }
    return d + ' Z';
  }
  function flawLayers(sh, g, id, line) {
    const inner = [], holes = [], over = [];
    (g.flaws || []).forEach((f, i) => {
      const [x, y] = flawSpot(sh, f, i);
      const cx = C + x;
      if (f.id === 'tear') {
        const pts = [];
        for (let k = 0; k <= 6; k++) pts.push([cx - 9 + k * 3, y - 3 + k + (k % 2 ? -2.4 : 2.4)]);
        const path = 'M' + pts.map(p => r1(p[0]) + ' ' + r1(p[1])).join(' L');
        const top = pts.map(p => r1(p[0]) + ' ' + r1(p[1] - 1.6)).join(' L');
        const bot = pts.slice().reverse().map(p => r1(p[0]) + ' ' + r1(p[1] + 1.6)).join(' L');
        holes.push(`<path d="M${top} L${bot} Z" fill="#000"/>`);
        over.push(`<path d="${path}" fill="none" stroke="${line}" stroke-width="1" stroke-linejoin="round" opacity=".85"/>` +
          `<path d="M${r1(cx - 4)} ${r1(y - 2)} l-2 -4 M${r1(cx + 3)} ${r1(y + 3)} l1.5 4.5 M${r1(cx + 7)} ${r1(y)} l3 -3" stroke="#fffaf0" stroke-width=".7" stroke-linecap="round"/>`);
      } else if (f.id === 'fade') {
        inner.push(`<ellipse cx="${r1(cx)}" cy="${r1(y)}" rx="15" ry="11" fill="url(#${id}f)"/>`);
      } else {
        const r = 5.5 + hash(f.seed, 3) * 3.5;
        inner.push(`<path d="${blob(cx, y, r, f.seed)}" fill="#6b4a1e" opacity=".45"/><path d="${blob(cx + 1, y + 1, r * 0.5, f.seed + 1)}" fill="#4a3112" opacity=".3"/>`);
      }
    });
    return { inner: inner.join(''), holes: holes.join(''), over: over.join('') };
  }

  /* ------------------------------------------------------------------ trims */
  const GOLD = '#c9a24a';
  function hemPoints(sh, step) {
    const out = [];
    sh.hems.forEach(h => { for (let x = h.x1 + step / 2; x <= h.x2 - step / 2 + 0.01; x += step) out.push([C + x, hemY(h, x)]); });
    return out;
  }
  // k: { line, piece(d), shadow(d) } from garment()
  function trimLayers(kind, sh, g, base, k) {
    let main = '', neck = '';
    const npts = sh.neck && sh.neck.pts ? sh.neck.pts.map(p => [C + p[0], p[1]]) : [];
    switch (kind) {
      case 'buttons': {
        const f = sh.front;
        if (!f) break;
        const btn = lum(base) < 0.22 ? mix(base, '#fff', 0.22) : mix(base, DARK, lum(base) > 0.55 ? 0.5 : 0.3);
        const bx = C + (f.x || 0);
        for (let y = f.y1; y <= f.y2 + 0.1; y += f.step) {
          main += `<circle cx="${bx}" cy="${r1(y)}" r="2.3" fill="${btn}" stroke="${k.line}" stroke-width=".5"/><circle cx="${r1(bx - 0.6)}" cy="${r1(y - 0.6)}" r=".8" fill="#fff" opacity=".35"/>`;
        }
        break;
      }
      case 'lace': {
        let d = '';
        sh.hems.forEach(h => {
          for (let x = h.x1; x < h.x2 - 2; x += 5) {
            const y = hemY(h, x + 2.5) + 0.5;
            d += `M${r1(C + x)} ${r1(y)} a2.5 2.5 0 0 0 5 0 Z `;
          }
        });
        main += `<path d="${d}" fill="#fbf6ea" stroke="#cbbd9f" stroke-width=".5"/>`;
        hemPoints(sh, 5).forEach(p => { main += `<circle cx="${r1(p[0])}" cy="${r1(p[1] + 2)}" r=".6" fill="#cbbd9f"/>`; });
        if (sh.neck && sh.neck.edge) neck += `<path d="${sh.neck.edge}" fill="none" stroke="#fbf6ea" stroke-width="2.6" stroke-dasharray="1.8 1.2"/>`;
        break;
      }
      case 'patches': {
        const cols = ['#d9a441', '#4a6a9c', '#c97b86', '#6f8f62'];
        const s1 = flawSpot(sh, { seed: 0.21 }, 3), s2 = flawSpot(sh, { seed: 0.83 }, 5);
        main += `<g transform="rotate(-8 ${r1(C + s1[0])} ${r1(s1[1])})"><rect x="${r1(C + s1[0] - 7)}" y="${r1(s1[1] - 6)}" width="14" height="12" rx="1.5" fill="${cols[0]}" stroke="${k.line}" stroke-width=".6"/><rect x="${r1(C + s1[0] - 5)}" y="${r1(s1[1] - 4)}" width="10" height="8" fill="none" stroke="#fffaf0" stroke-width=".6" stroke-dasharray="1.4 1.1"/></g>`;
        main += `<circle cx="${r1(C + s2[0])}" cy="${r1(s2[1])}" r="6" fill="${cols[1]}" stroke="${k.line}" stroke-width=".6"/><circle cx="${r1(C + s2[0])}" cy="${r1(s2[1])}" r="4" fill="none" stroke="#fffaf0" stroke-width=".6" stroke-dasharray="1.4 1.1"/>`;
        break;
      }
      case 'beads': {
        const bead = (p, i, dy) => `<circle cx="${r1(p[0])}" cy="${r1(p[1] + dy)}" r="1.15" fill="${i % 2 ? '#fbf5e6' : '#d8b45a'}" stroke="#8a6a2a" stroke-width=".25"/>`;
        hemPoints(sh, 3.4).forEach((p, i) => { main += bead(p, i, -2.2); });
        npts.forEach((p, i) => { neck += bead(p, i, 1.8); });
        break;
      }
      case 'fringe': {
        const fc = mix(base, DARK, 0.3);
        let d = '';
        hemPoints(sh, 2.4).forEach((p, i) => {
          const len = 12 + hash(i * 0.13, 2) * 5, sway = (hash(i * 0.29, 4) - 0.5) * 3;
          d += `M${r1(p[0])} ${r1(p[1])} q${r1(sway / 2)} ${r1(len / 2)} ${r1(sway)} ${r1(len)} `;
        });
        main += `<path d="${d}" fill="none" stroke="${fc}" stroke-width=".9" stroke-linecap="round"/>`;
        sh.hems.forEach(h => { main += `<path d="M${r1(C + h.x1)} ${r1(h.y)} L${r1(C + h.x2)} ${r1(h.y)}" stroke="${k.line}" stroke-width="1.2" opacity=".6"/>`; });
        break;
      }
      case 'belt': {
        const w = sh.waist;
        if (!w) break;
        const y = w.y, hw = w.hw + 0.8;
        const leather = lum(base) < 0.3 ? '#a77649' : '#3b2418';
        const band = `M${r1(C - hw)} ${r1(y - 2.6)} Q${C} ${r1(y - 1.2)} ${r1(C + hw)} ${r1(y - 2.6)} L${r1(C + hw)} ${r1(y + 2.6)} Q${C} ${r1(y + 4)} ${r1(C - hw)} ${r1(y + 2.6)} Z`;
        main += `<path d="${band}" fill="#000" opacity=".25" filter="url(#${k.id}b)" transform="translate(0 1.5)"/>` +
          `<path d="${band}" fill="${leather}" stroke="${mix(leather, '#000', 0.4)}" stroke-width=".5"/>` +
          `<path d="M${r1(C - hw)} ${r1(y - 1.4)} Q${C} ${r1(y)} ${r1(C + hw)} ${r1(y - 1.4)}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width=".7"/>` +
          `<rect x="${C - 4.5}" y="${r1(y - 3.6)}" width="9" height="8.2" rx="1.6" fill="none" stroke="${GOLD}" stroke-width="1.5"/>` +
          `<path d="M${C - 3} ${r1(y + 0.5)} H${C + 2}" stroke="${GOLD}" stroke-width="1" stroke-linecap="round"/>`;
        break;
      }
      case 'sash': {
        const w = sh.waist;
        if (!w) break;
        const y = w.y, hw = w.hw + 0.8, bx = r1(C + w.hw * 0.45), by = y;
        const band = `M${r1(C - hw)} ${r1(y - 3.6)} Q${C} ${r1(y - 2)} ${r1(C + hw)} ${r1(y - 3.6)} L${r1(C + hw)} ${r1(y + 3.6)} Q${C} ${r1(y + 5.2)} ${r1(C - hw)} ${r1(y + 3.6)} Z`;
        const at = (dx, dy) => r1(bx + dx) + ' ' + r1(by + dy);
        const tails = [`M${at(-1.5, 2)} Q${at(-5, 24)} ${at(-9, 46)} L${at(-2.5, 43)} Q${at(0.5, 22)} ${at(1.5, 2)} Z`,
          `M${at(0.5, 2)} Q${at(4, 20)} ${at(9, 37)} L${at(12.5, 32)} Q${at(6, 17)} ${at(3, 1)} Z`];
        const loops = [`M${at(0, 0)} Q${at(-13, -13)} ${at(-16, -2)} Q${at(-11, 7)} ${at(0, 0)} Z`, `M${at(0, 0)} Q${at(13, -12)} ${at(16, -1)} Q${at(12, 7)} ${at(0, 0)} Z`];
        const knot = `M${at(-3.2, -3.4)} Q${at(0, -4.4)} ${at(3.2, -3.4)} L${at(3.2, 3.4)} Q${at(0, 4.4)} ${at(-3.2, 3.4)} Z`;
        main += k.shadow(band) + k.piece(band);
        tails.forEach(d => { main += k.shadow(d) + k.piece(d); });
        loops.forEach(d => { main += k.shadow(d) + k.piece(d); });
        main += `<path d="M${at(-1, -1)} Q${at(-8, -6)} ${at(-12, -2)} M${at(1, -1)} Q${at(8, -6)} ${at(12, -1)}" fill="none" stroke="${k.line}" stroke-width=".6" opacity=".6"/>`;
        main += k.shadow(knot) + k.piece(knot);
        break;
      }
      default: break;
    }
    return { main, neck };
  }

  /* --------------------------------------------------------- form & hanger */
  function formSVG(id) {
    const torso = symPath([[12, 44], ['Q', 30, 44, 40, 54], ['Q', 44, 60, 40, 84], ['Q', 33, 104, 28, 118], ['Q', 36, 138, 34, 156], ['Q', 28, 166, 0, 166]]);
    return `<g class="form"><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="58" y1="0" x2="142" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".4"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#6e5640" stop-opacity=".2"/></linearGradient>` +
      `<path d="M100 238 L75 255 M100 238 L125 255 M100 238 V257" stroke="${WOOD}" stroke-width="2.4" stroke-linecap="round"/>` +
      `<rect x="98.3" y="160" width="3.4" height="80" rx="1.5" fill="${WOOD}"/>` +
      `<rect x="93.5" y="26" width="13" height="24" rx="5" fill="${FORM_SHADE}" stroke="${FORM_LINE}" stroke-width=".9"/>` +
      `<path d="${torso}" fill="${FORM}"/><path d="${torso}" fill="url(#${id}g)" stroke="${FORM_LINE}" stroke-width="1"/>` +
      `<path d="M100 48 V160" stroke="${FORM_LINE}" stroke-width=".6" stroke-dasharray="2 2.5" opacity=".6"/>` +
      `<ellipse cx="100" cy="26" rx="8" ry="2.8" fill="${WOOD}"/><circle cx="100" cy="20.5" r="2.3" fill="${WOOD}"/></g>`;
  }
  function hangerBack(bottom) {
    if (bottom) return `<path d="M64 44 H136" stroke="${WOOD}" stroke-width="3.6" stroke-linecap="round"/>`;
    return `<path d="M58 57 Q100 32 142 57" fill="none" stroke="${WOOD}" stroke-width="3.6" stroke-linecap="round"/>`;
  }
  function hangerFront(bottom) {
    const hook = `<path d="M100 ${bottom ? 42 : 40} V33 C100 25 107 24 107 17.5 C107 11 101 9 97.5 12" fill="none" stroke="${METAL}" stroke-width="1.8" stroke-linecap="round"/>`;
    if (!bottom) return hook;
    return hook + `<rect x="69" y="40.5" width="6" height="9" rx="1.2" fill="${METAL}" stroke="#6f7178" stroke-width=".5"/><rect x="125" y="40.5" width="6" height="9" rx="1.2" fill="${METAL}" stroke="#6f7178" stroke-width=".5"/>`;
  }

  /* -------------------------------------------------------------- garment */
  function garment(g, opts) {
    opts = opts || {};
    const id = 'te' + (++uid);
    const col = opt('color', g.color), fab = opt('fabric', g.fabric);
    const base = col.hex, ink = inkFor(base), line = lineFor(base), detail = detailFor(base);
    const sh = buildShape(g);
    const printOpt = byId(D.options.print, g.print) || D.options.print[0];
    const trimOpt = byId(D.options.trim, g.trim) || D.options.trim[0];
    const printKind = printOpt.draw || printOpt.id;
    const bottom = g.type === 'skirt' || g.type === 'trousers';
    const hanger = opts.mode === 'hanger';
    const dy = hanger && bottom ? -70 : 0;

    // One print pattern per angle: straight for the body, tilted for each sleeve.
    const pid = tilt => id + 'p' + (tilt > 0 ? 'r' : tilt < 0 ? 'l' : '');
    let defs = '', pat = false;
    if (printKind !== 'none') {
      [0, 1, -1].forEach(tl => {
        if (tl && !sh.parts.some(p => p.tilt === tl)) return;
        const s = printPattern(pid(tl), printKind, base, ink, g.customPrint, -tl * 11);
        if (s) { defs += s; pat = true; }
      });
    }
    const tex = texturePattern(id + 't', fab.texture);
    defs += tex;
    defs += shadingDefs(id, fab);
    sh.parts.forEach((p, i) => { defs += `<clipPath id="${id}c${i}"><path d="${p.d}"/></clipPath>`; });
    const fl = flawLayers(sh, g, id, line);
    defs += `<mask id="${id}m" maskUnits="userSpaceOnUse" x="-20" y="-20" width="240" height="320"><rect x="-20" y="-20" width="240" height="320" fill="#fff"/>` +
      `${sh.neck && sh.neck.cut ? `<path d="${sh.neck.cut}" fill="#000"/>` : ''}${fl.holes}</mask>`;

    const dark = lum(base) < 0.3;
    const shadeOp = r1((0.18 + (fab.depth == null ? 0.2 : fab.depth) * 0.35) * 100) / 100;
    const lightOp = r1((0.12 + (fab.sheen || 0) * 0.3 + (dark ? 0.06 : 0)) * 100) / 100;

    const overlay = tilt =>
      (pat ? `<rect width="200" height="265" fill="url(#${pid(tilt)})"/>` : '') +
      (tex ? `<rect width="200" height="265" fill="url(#${id}t)"/>` : '') +
      `<rect width="200" height="265" fill="url(#${id}s)"/>` +
      (fab.sheen > 0.3 ? `<rect width="200" height="265" fill="url(#${id}h)"/>` : '') +
      (fab.texture === 'pile' ? `<rect width="200" height="265" fill="url(#${id}v)"/>` : '');
    // A small separate piece of the same fabric (lapel, pocket flap, sash), and the soft shadow it casts.
    const piece = (d, tilt) => `<path d="${d}" fill="${base}"/>` +
      (pat ? `<path d="${d}" fill="url(#${pid(tilt || 0)})"/>` : '') +
      (tex ? `<path d="${d}" fill="url(#${id}t)"/>` : '') +
      `<path d="${d}" fill="url(#${id}s)" stroke="${line}" stroke-width="1" stroke-linejoin="round"/>`;
    const shadow = d => `<path d="${d}" fill="#000" opacity=".22" filter="url(#${id}b)" transform="translate(1.2 2)"/>`;
    const stroke = (d, c, w, o) => d ? `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"${o < 1 ? ` stroke-opacity="${o}"` : ''} stroke-linecap="round" stroke-linejoin="round"/>` : '';

    let parts = '';
    sh.parts.forEach((p, i) => {
      const isBody = p.role === 'body';
      parts += `<path d="${p.d}" fill="${base}"/><g clip-path="url(#${id}c${i})">${overlay(p.tilt)}`;
      const neckShade = isBody && sh.neck && sh.neck.edge ? stroke(sh.neck.edge, '#000', 5, 0.3) : '';
      if (p.shade.length || p.light.length || neckShade) {
        parts += `<g filter="url(#${id}b)">${stroke(p.shade.join(' '), '#000', 8, shadeOp)}${stroke(p.light.join(' '), '#fff', 5.5, lightOp)}${neckShade}</g>`;
      }
      parts += stroke(p.creases.join(' '), line, 0.8, 0.5) + stroke(p.lines.join(' '), detail, 0.9, 0.75);
      if (isBody) {
        if (fab.texture === 'twill') {
          let st = '';
          sh.hems.forEach(h => { st += `M${r1(C + h.x1)} ${r1(h.y - 3.5)} L${r1(C + h.x2)} ${r1(h.y - 3.5)} `; });
          parts += `<path d="${st}" stroke="#d9a441" stroke-width=".7" stroke-dasharray="1.8 1.4"/>`;
        }
        parts += fl.inner;
        if (sh.neck && sh.neck.edge) parts += stroke(sh.neck.edge, line, 1.1, 1);
      }
      parts += `</g><path d="${p.d}" fill="none" stroke="${line}" stroke-width="1.25" stroke-linejoin="round"/>`;
    });
    sh.flaps.forEach(d => { parts += shadow(d) + piece(d); });
    sh.lapels.forEach(d => { parts += shadow(d) + piece(d); });
    const trims = trimLayers(trimOpt.draw || trimOpt.id, sh, g, base, { line, piece, shadow, id });

    const label = esc(g.name || 'Garment');
    const body = `<g transform="translate(0 ${dy})"><g mask="url(#${id}m)">${parts}${fl.over}${trims.main}</g>${trims.neck}</g>`;
    return `<svg class="${opts.cls || 'garment'}" viewBox="0 0 200 265" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs>` +
      (hanger ? hangerBack(bottom) : formSVG(id)) + body + (hanger ? hangerFront(bottom) : '') + '</svg>';
  }

  /* ------------------------------------------------------------- shoppers */
  function person(seed, color) {
    const skins = ['#f3cfb0', '#e3ad87', '#c68863', '#9a6544', '#6b4229'];
    const hairs = ['#2b1d16', '#6b3e26', '#d9a441', '#a23b2a', '#1d1d26', '#b9b0a8', '#3a2a4a'];
    const skin = skins[Math.floor(hash(seed, 1) * skins.length)];
    const hair = hairs[Math.floor(hash(seed, 2) * hairs.length)];
    const st = Math.floor(hash(seed, 3) * 5);
    const bg = mix(color, '#ffffff', 0.62);
    let back = '', front = '';
    if (st === 0) { back = `<path d="M17 26 Q17 10 30 10 Q43 10 43 26 L45 44 L15 44 Z" fill="${hair}"/>`; front = `<path d="M19 24 Q21 13 30 13 Q39 13 41 24 Q34 18 24 21 Z" fill="${hair}"/>`; }
    else if (st === 1) { front = `<path d="M19 25 Q18 12 30 12 Q42 12 41 25 Q37 17 30 18 Q23 17 19 25 Z" fill="${hair}"/>`; }
    else if (st === 2) { back = `<circle cx="30" cy="9" r="6" fill="${hair}"/>`; front = `<path d="M19 24 Q20 13 30 13 Q40 13 41 24 Q35 17 19 24 Z" fill="${hair}"/>`; }
    else if (st === 3) { front = ''; [[20, 19], [25, 14], [31, 13], [37, 15], [41, 21], [18, 25], [42, 27]].forEach(p => { front += `<circle cx="${p[0]}" cy="${p[1]}" r="5" fill="${hair}"/>`; }); }
    else { back = `<path d="M18 24 Q18 11 30 11 Q42 11 42 24 L43 33 L17 33 Z" fill="${hair}"/>`; front = `<path d="M19 22 Q22 12 30 12 Q38 12 41 22 L30 18 Z" fill="${hair}"/>`; }
    return `<svg class="avatar" viewBox="0 0 60 60" aria-hidden="true"><rect width="60" height="60" fill="${bg}"/>${back}` +
      `<path d="M8 62 Q10 42 30 42 Q50 42 52 62 Z" fill="${color}" stroke="${INK}" stroke-width="1.4"/>` +
      `<rect x="26" y="34" width="8" height="9" fill="${skin}"/>` +
      `<circle cx="30" cy="26" r="11" fill="${skin}" stroke="${INK}" stroke-width="1.2"/>${front}` +
      `<circle cx="26" cy="27" r="1.3" fill="${INK}"/><circle cx="34" cy="27" r="1.3" fill="${INK}"/>` +
      `<path d="M26.5 31.5 Q30 34 33.5 31.5" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/></svg>`;
  }

  /* ---------------------------------------------------------------- icons */
  const ICONS = {
    coin: '<circle cx="12" cy="12" r="9"/><path d="M15 8.6a2.6 2.6 0 0 0-5 1v4.4c0 1.2-.6 2-1.5 2.5h7M8.5 12.4h5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8z"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    tag: '<path d="M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5z"/><circle cx="8" cy="8.5" r="1.5"/>',
    scissors: '<circle cx="6" cy="6.5" r="3"/><circle cx="6" cy="17.5" r="3"/><path d="M8.5 8.2L20 18M8.5 15.8L20 6"/>',
    needle: '<path d="M19.5 4.5L6 18l-1.5 1.5M17 4l3 3"/><path d="M4 9c3-4 8-4 8 0s-6 6-3 9"/>',
    hanger: '<path d="M12 7.5c0-1.5 1.2-2.5 2.5-2.5S17 6 17 7.3c0 1.6-1.6 2-3 2.9L12 11.5 3 17.5h18l-9-6"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    undo: '<path d="M9 7L4.5 11.5 9 16"/><path d="M4.5 11.5H15a4.5 4.5 0 0 1 0 9h-3"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>',
    store: '<path d="M3 9l2-5h14l2 5"/><path d="M3 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3"/><path d="M5 12v8h14v-8M10 20v-5h4v5"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    cloth: '<path d="M4 6h12a4 4 0 0 1 4 4v8H8a4 4 0 0 1-4-4z"/><path d="M8 18a4 4 0 0 1-4-4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5"/><circle cx="12" cy="17" r=".6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    door: '<path d="M6 21V4h12v17M3 21h18"/><circle cx="15" cy="13" r="1"/>',
    brush: '<path d="M14.5 4.5l5 5-8 8-5-5z"/><path d="M6.5 12.5c-2 0-3 1.5-3 3.5 0 1.5-.5 2.5-1.5 3 3 1 7 .5 8-3"/>',
    eraser: '<path d="M8 20h12M4.5 15.5l9-9 6 6-7.5 7.5H9z"/><path d="M9.5 10.5l6 6"/>'
  };
  function icon(name, cls) {
    return `<svg class="ico ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  }
  function logo() {
    return `<svg class="logo" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="#ff4f6d"/><path d="M24 15c0-2.5 1.8-4 4-4s3.8 1.6 3.8 3.6c0 2.6-2.6 3.2-4.8 4.6L24 21 11 30h26l-13-9" fill="none" stroke="#fffaf0" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 35h20" stroke="#fffaf0" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="3 3"/></svg>`;
  }

  return { garment, person, icon, logo, mix, lum, inkFor, buildShape };
})();
