/*
  Thread Empire: SVG drawing
  ==========================
  TE_Draw.garment(g, { mode: 'form' | 'hanger', cls }) returns an SVG string.

  Each garment is built from layered parts:
    form or hanger > sleeves > body > collar
    each part: flat colour > print (clipped) > fabric texture > shading > outline
    then details (seams, folds, lapels) > stains and fades > tears (cut through by a mask)
    > trims > neckline trims
  The neckline is cut with an SVG mask, so the form or hanger shows through.

  Drawing coordinates: the viewBox is 200 x 265 and the centre line is x = 100.
  Shapes are written as right-hand half outlines (x = offset from centre) and mirrored.
*/
var TE_Draw = (function () {
  'use strict';
  const D = TE_DATA;
  const INK = '#1f2340';
  const FORM = '#efe2c8';
  const FORM_SHADE = '#dccaa6';
  const WOOD = '#9a6a45';
  const METAL = '#8f95a3';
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
  function inkFor(base) { return lum(base) > 0.58 ? mix(base, INK, 0.72) : mix(base, '#fffaf0', 0.82); }
  function accentFor(base) { return lum(base) > 0.58 ? '#d4708f' : '#f2c14e'; }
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
      case 'short': return [[sx - 2, sy - 1], ['Q', sx + 10, sy, sx + 16 * w, sy + 25], ['L', sx + 4 * w, uy + 5], ['L', ux, uy]];
      case 'long': return [[sx - 2, sy - 1], ['Q', sx + 12, sy + 2, sx + 19 * w, sy + 60], ['L', sx + 23 * w, sy + 98], ['L', sx + 11 * w, sy + 100], ['L', sx + 3, uy + 30], ['L', ux, uy]];
      case 'puff': return [[sx - 4, sy - 1], ['Q', sx + 26 * w, sy - 16, sx + 24 * w, sy + 18], ['Q', sx + 22 * w, sy + 30, sx + 12 * w, uy + 5], ['L', sx + 1, uy + 5], ['L', ux, uy]];
      case 'bell': return [[sx - 2, sy - 1], ['Q', sx + 10, sy + 2, sx + 15 * w, sy + 50], ['L', sx + 34 * w, sy + 96], ['Q', sx + 22 * w, sy + 106, sx + 5 * w, sy + 98], ['L', sx + 3, uy + 24], ['L', ux, uy]];
      default: return null;
    }
  }
  function sleeveCuff(kind, u, w) {
    const { sx, sy, uy } = u;
    if (kind === 'puff') return `M${A(sx + 12 * w, uy + 5)} L${A(sx + 1, uy + 5)} M${A(-sx - 12 * w, uy + 5)} L${A(-sx - 1, uy + 5)}`;
    if (kind === 'long') return `M${A(sx + 21.5 * w, sy + 91)} L${A(sx + 9.5 * w, sy + 93)} M${A(-sx - 21.5 * w, sy + 91)} L${A(-sx - 9.5 * w, sy + 93)}`;
    return '';
  }

  function buildShape(g) {
    const t = g.type, fit = g.fit || 'relaxed', li = LI[g.length] == null ? 1 : LI[g.length];
    const sh = { parts: [], hems: [], details: [], folds: [], rows: [], yr: [0, 0], front: null, neck: null, lapels: [], pockets: '', type: t };
    if (t === 'top' || t === 'dress' || t === 'jacket') {
      const u = upperFrame(g);
      sh.u = u;
      sh.neck = neckline(g);
      const w = SLEEVE_W[fit] * (t === 'jacket' ? 1.1 : 1);
      const segs = sleeveSegs(g.sleeves, u, w);
      if (segs) {
        sh.parts.push({ d: sidePath(segs, 1), role: 'sleeve' }, { d: sidePath(segs, -1), role: 'sleeve' });
        const cuff = sleeveCuff(g.sleeves, u, w);
        if (cuff) sh.details.push(cuff);
      }
      if (t === 'top') {
        const hy = [118, 140, 165][li];
        const hx = { fitted: [27, 31, 35], relaxed: [35, 37, 40], oversized: [46, 48, 50] }[fit][li];
        const wc = fit === 'fitted' ? 23 : u.ux - 2;
        sh.parts.push({ d: symPath([[13, 46], ['L', u.sx, u.sy], ['L', u.ux, u.uy], ['Q', wc, (u.uy + hy) / 2 + 6, hx, hy], ['Q', hx * 0.5, hy + 2, 0, hy + 2]], [0, 52]), role: 'body' });
        sh.hems.push({ x1: -hx, x2: hx, y: hy, sag: 2 });
        sh.rows = [[50, u.sx - 8], [u.uy, u.ux], [hy, hx]];
        sh.yr = [sh.neck.bottom + 10, hy - 8];
        sh.front = { y1: sh.neck.bottom + 8, y2: hy - 8, step: 12 };
      } else if (t === 'dress') {
        const hy = [180, 212, 244][li];
        const wx = { fitted: 25, relaxed: 30, oversized: 40 }[fit];
        const hx = { fitted: [36, 40, 44], relaxed: [46, 54, 62], oversized: [56, 66, 76] }[fit][li];
        sh.parts.push({ d: symPath([[13, 46], ['L', u.sx, u.sy], ['L', u.ux, u.uy], ['Q', u.ux - 3, 106, wx, 118], ['Q', wx + (hx - wx) * 0.25, (118 + hy) / 2, hx, hy], ['Q', hx * 0.5, hy + 5, 0, hy + 5]], [0, 52]), role: 'body' });
        if (fit !== 'oversized') sh.details.push(`M${A(-wx, 118)} Q${A(0, 121)} ${A(wx, 118)}`);
        sh.hems.push({ x1: -hx, x2: hx, y: hy, sag: 5 });
        sh.rows = [[50, u.sx - 8], [u.uy, u.ux], [118, wx], [hy, hx]];
        sh.yr = [sh.neck.bottom + 10, hy - 12];
        sh.front = { y1: sh.neck.bottom + 8, y2: 112, step: 11 };
        if (fit !== 'fitted') foldLines(sh, 122, hy, wx, hx);
      } else {
        const hy = [126, 152, 200][li];
        const hx = { fitted: [33, 37, 42], relaxed: [40, 43, 48], oversized: [50, 53, 58] }[fit][li];
        sh.parts.push({ d: symPath([[12, 45], ['L', u.sx, u.sy], ['L', u.ux, u.uy], ['Q', u.ux - 2, (u.uy + hy) / 2, hx, hy], ['Q', hx * 0.5, hy + 2, 0, hy + 2]], [0, 50]), role: 'body' });
        sh.details.push(`M${A(0, sh.neck.bottom)} L${A(0, hy + 2)}`);
        if (g.neckline === 'v') {
          const b = sh.neck.bottom;
          [1, -1].forEach(s => sh.lapels.push(`M${P(13, 46, s)} L${P(25, 60, s)} L${P(19, 68, s)} L${P(2, b, s)} Z`));
        }
        if (li >= 1) {
          const py = hy - 24;
          sh.pockets = `M${A(14, py)} L${A(30, py)} M${A(-14, py)} L${A(-30, py)}`;
        }
        sh.hems.push({ x1: -hx, x2: hx, y: hy, sag: 2 });
        sh.rows = [[50, u.sx - 8], [u.uy, u.ux], [hy, hx]];
        sh.yr = [Math.min(sh.neck.bottom + 10, hy - 20), hy - 8];
        sh.front = { y1: sh.neck.bottom + 4, y2: hy - 12, step: 15, x: 4 };
      }
      if (sh.neck.collar) sh.parts.push({ d: sh.neck.collar, role: 'collar' });
    } else if (t === 'skirt') {
      const hy = [165, 200, 240][li];
      const wx = { fitted: 27, relaxed: 29, oversized: 31 }[fit];
      const hx = { fitted: [33, 35, 37], relaxed: [44, 52, 60], oversized: [54, 66, 78] }[fit][li];
      sh.parts.push({ d: symPath([[0, 114], ['L', wx, 114], ['L', wx + 0.6, 123], ['Q', wx + (hx - wx) * 0.2, (123 + hy) / 2, hx, hy], ['Q', hx * 0.5, hy + 4, 0, hy + 4]]), role: 'body' });
      sh.details.push(`M${A(-wx - 0.6, 123)} L${A(wx + 0.6, 123)}`);
      sh.hems.push({ x1: -hx, x2: hx, y: hy, sag: 4 });
      sh.rows = [[123, wx], [hy, hx]];
      sh.yr = [130, hy - 8];
      sh.front = { y1: 130, y2: hy - 12, step: 13 };
      if (fit !== 'fitted') foldLines(sh, 126, hy, wx, hx);
    } else {
      const hy = [166, 210, 246][li];
      const hip = { fitted: 33, relaxed: 35, oversized: 40 }[fit];
      let leg = { fitted: [29, 7], relaxed: [35, 5], oversized: [46, 2] }[fit];
      if (li === 0) leg = [hip + 3, 3];
      sh.parts.push({ d: symPath([[0, 114], ['L', 30, 114], ['L', 30.5, 123], ['Q', hip + 1, 140, leg[0], hy], ['L', leg[1], hy], ['L', 2.5, 158]]), role: 'body' });
      sh.details.push(`M${A(-30.5, 123)} L${A(30.5, 123)}`, `M${A(0, 123)} Q${A(5, 140)} ${A(1, 152)}`);
      if (li > 0) { const cx = (leg[0] + leg[1]) / 2; sh.folds.push(`M${A(cx, 156)} L${A(cx + 1, hy - 3)} M${A(-cx, 156)} L${A(-cx - 1, hy - 3)}`); }
      sh.hems.push({ x1: -leg[0], x2: -leg[1], y: hy, sag: 0 }, { x1: leg[1], x2: leg[0], y: hy, sag: 0 });
      sh.rows = [[123, 30], [150, 34]];
      sh.yr = [128, 150];
      sh.front = { y1: 118.5, y2: 118.5, step: 10 };
    }
    return sh;
  }
  function foldLines(sh, y1, y2, wx, hx) {
    let d = '';
    [0.35, 0.75].forEach(f => {
      [1, -1].forEach(s => { d += ` M${P(wx * f, y1, s)} Q${P(hx * f * 0.9, (y1 + y2) / 2, s)} ${P(hx * f, y2 - 2, s)}`; });
    });
    sh.folds.push(d.trim());
  }

  /* -------------------------------------------------------------- patterns */
  function colorHex(id) { const c = byId(D.options.color, id); return c ? c.hex : ''; }

  function printPattern(pid, kind, base, ink, grid) {
    const acc = accentFor(base);
    switch (kind) {
      case 'stripes': return `<pattern id="${pid}" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="5" height="12" fill="${ink}" opacity=".85"/></pattern>`;
      case 'dots': return `<pattern id="${pid}" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="2.4" fill="${ink}"/><circle cx="10.5" cy="10.5" r="2.4" fill="${ink}"/></pattern>`;
      case 'check': return `<pattern id="${pid}" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="8" height="16" fill="${ink}" opacity=".4"/><rect width="16" height="8" fill="${ink}" opacity=".4"/></pattern>`;
      case 'floral': {
        const flower = (x, y, r) => {
          let s = '';
          for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; s += `<circle cx="${r1(x + Math.cos(a) * r)}" cy="${r1(y + Math.sin(a) * r)}" r="${r1(r * 0.8)}" fill="${ink}"/>`; }
          return s + `<circle cx="${x}" cy="${y}" r="${r1(r * 0.6)}" fill="${acc}"/>`;
        };
        return `<pattern id="${pid}" width="26" height="26" patternUnits="userSpaceOnUse"><ellipse cx="17" cy="6" rx="3.2" ry="1.4" transform="rotate(-30 17 6)" fill="#5f8f5a" opacity=".85"/><ellipse cx="4" cy="20" rx="3" ry="1.3" transform="rotate(25 4 20)" fill="#5f8f5a" opacity=".85"/>${flower(8, 8, 3.2)}${flower(20, 19, 2.3)}</pattern>`;
      }
      case 'custom': {
        let cells = '';
        (grid || []).forEach((c, i) => {
          const h = colorHex(c);
          if (h) cells += `<rect x="${(i % 8) * 3.5}" y="${Math.floor(i / 8) * 3.5}" width="3.6" height="3.6" fill="${h}"/>`;
        });
        return `<pattern id="${pid}" width="28" height="28" patternUnits="userSpaceOnUse">${cells}</pattern>`;
      }
      default: return '';
    }
  }
  function texturePattern(tid, tex) {
    switch (tex) {
      case 'twill': return `<pattern id="${tid}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="5" height="1.8" fill="#fff" opacity=".14"/></pattern>`;
      case 'slub': return `<pattern id="${tid}" width="24" height="6" patternUnits="userSpaceOnUse"><path d="M0 1.5H9M13 1.5H22M4 4.5H16" stroke="#fff" stroke-opacity=".2" stroke-width=".8"/><path d="M17 4.5H24" stroke="#000" stroke-opacity=".1" stroke-width=".8"/></pattern>`;
      case 'speckle': return `<pattern id="${tid}" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="2" r=".8" fill="#fff" opacity=".25"/><circle cx="5" cy="5.5" r=".7" fill="#000" opacity=".18"/><circle cx="5.5" cy="1" r=".5" fill="#fff" opacity=".18"/></pattern>`;
      case 'pile': return `<pattern id="${tid}" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="1.5" height="3" fill="#000" opacity=".07"/></pattern>`;
      case 'sheen': return '';
      default: return `<pattern id="${tid}" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0L4 4" stroke="#000" stroke-opacity=".06" stroke-width=".6"/></pattern>`;
    }
  }
  function shadingDefs(id, fab) {
    const depth = fab.depth == null ? 0.2 : fab.depth, sheen = fab.sheen || 0;
    let s = `<linearGradient id="${id}s" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="160" y2="0">` +
      `<stop offset="0" stop-color="#000" stop-opacity="${r1(depth * 1.1 * 100) / 100}"/>` +
      `<stop offset=".32" stop-color="#fff" stop-opacity="${r1((0.06 + sheen * 0.22) * 100) / 100}"/>` +
      `<stop offset=".55" stop-color="#fff" stop-opacity="0"/>` +
      `<stop offset="1" stop-color="#000" stop-opacity="${r1(depth * 1.25 * 100) / 100}"/></linearGradient>`;
    if (sheen > 0.3) {
      s += `<linearGradient id="${id}h" gradientUnits="userSpaceOnUse" x1="50" y1="40" x2="150" y2="230">` +
        `<stop offset=".28" stop-color="#fff" stop-opacity="0"/><stop offset=".38" stop-color="#fff" stop-opacity="${r1(sheen * 40) / 100}"/>` +
        `<stop offset=".46" stop-color="#fff" stop-opacity="0"/><stop offset=".62" stop-color="#fff" stop-opacity="0"/>` +
        `<stop offset=".68" stop-color="#fff" stop-opacity="${r1(sheen * 22) / 100}"/><stop offset=".74" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
    }
    if (fab.texture === 'pile') {
      s += `<radialGradient id="${id}v" gradientUnits="userSpaceOnUse" cx="96" cy="110" r="105"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>`;
    }
    s += `<radialGradient id="${id}f"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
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
  function flawLayers(sh, g, id) {
    const inner = [], holes = [], over = [];
    (g.flaws || []).forEach((f, i) => {
      const [x, y] = flawSpot(sh, f, i);
      const cx = C + x;
      if (f.id === 'tear') {
        const pts = [];
        for (let k = 0; k <= 6; k++) pts.push([cx - 9 + k * 3, y - 3 + k + (k % 2 ? -2.4 : 2.4)]);
        const line = 'M' + pts.map(p => r1(p[0]) + ' ' + r1(p[1])).join(' L');
        const top = pts.map(p => r1(p[0]) + ' ' + r1(p[1] - 1.6)).join(' L');
        const bot = pts.slice().reverse().map(p => r1(p[0]) + ' ' + r1(p[1] + 1.6)).join(' L');
        holes.push(`<path d="M${top} L${bot} Z" fill="#000"/>`);
        over.push(`<path d="${line}" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" opacity=".8"/>` +
          `<path d="M${r1(cx - 4)} ${r1(y - 2)} l-2 -4 M${r1(cx + 3)} ${r1(y + 3)} l1.5 4.5 M${r1(cx + 7)} ${r1(y)} l3 -3" stroke="#fffaf0" stroke-width=".9" stroke-linecap="round"/>`);
      } else if (f.id === 'fade') {
        inner.push(`<ellipse cx="${r1(cx)}" cy="${r1(y)}" rx="15" ry="11" fill="url(#${id}f)"/>`);
      } else {
        const r = 5.5 + hash(f.seed, 3) * 3.5;
        inner.push(`<path d="${blob(cx, y, r, f.seed)}" fill="#6b4a1e" opacity=".5"/><path d="${blob(cx + 1, y + 1, r * 0.5, f.seed + 1)}" fill="#4a3112" opacity=".35"/>`);
      }
    });
    return { inner: inner.join(''), holes: holes.join(''), over: over.join('') };
  }

  /* ------------------------------------------------------------------ trims */
  function hemPoints(sh, step) {
    const out = [];
    sh.hems.forEach(h => { for (let x = h.x1 + step / 2; x <= h.x2 - step / 2 + 0.01; x += step) out.push([C + x, hemY(h, x)]); });
    return out;
  }
  function trimLayers(kind, sh, g, base) {
    let main = '', neck = '';
    const npts = sh.neck && sh.neck.pts ? sh.neck.pts.map(p => [C + p[0], p[1]]) : [];
    switch (kind) {
      case 'buttons': {
        const f = sh.front;
        if (!f) break;
        const btn = lum(base) > 0.55 ? INK : '#f6eedb';
        const bx = C + (f.x || 0);
        for (let y = f.y1; y <= f.y2 + 0.1; y += f.step) {
          main += `<circle cx="${bx}" cy="${r1(y)}" r="3.2" fill="${btn}" stroke="${INK}" stroke-width=".8"/><circle cx="${bx - 0.9}" cy="${r1(y)}" r=".55" fill="${base}"/><circle cx="${bx + 0.9}" cy="${r1(y)}" r=".55" fill="${base}"/>`;
        }
        break;
      }
      case 'lace': {
        let d = '';
        sh.hems.forEach(h => {
          for (let x = h.x1; x < h.x2 - 2; x += 6) {
            const y = hemY(h, x + 3) + 1;
            d += `M${r1(C + x)} ${r1(y)} a3 3 0 0 0 6 0 Z `;
          }
        });
        main += `<path d="${d}" fill="#fbf6ea" stroke="#c9b99a" stroke-width=".7"/>`;
        hemPoints(sh, 6).forEach(p => { main += `<circle cx="${r1(p[0])}" cy="${r1(p[1] + 2.6)}" r=".8" fill="#c9b99a"/>`; });
        if (sh.neck && sh.neck.edge) neck += `<path d="${sh.neck.edge}" fill="none" stroke="#fbf6ea" stroke-width="3.2" stroke-dasharray="2.2 1.4"/>`;
        break;
      }
      case 'patches': {
        const cols = ['#f2c14e', '#2a57c6', '#d4708f', '#3f9a6a'].filter(c => Math.abs(lum(c) - lum(base)) > 0.12 || c !== base);
        const s1 = flawSpot(sh, { seed: 0.21 }, 3), s2 = flawSpot(sh, { seed: 0.83 }, 5);
        main += `<g transform="rotate(-8 ${r1(C + s1[0])} ${r1(s1[1])})"><rect x="${r1(C + s1[0] - 7)}" y="${r1(s1[1] - 6)}" width="14" height="12" rx="2" fill="${cols[0]}" stroke="${INK}" stroke-width=".8"/><rect x="${r1(C + s1[0] - 5)}" y="${r1(s1[1] - 4)}" width="10" height="8" fill="none" stroke="#fffaf0" stroke-width=".8" stroke-dasharray="1.5 1.2"/></g>`;
        main += `<circle cx="${r1(C + s2[0])}" cy="${r1(s2[1])}" r="6" fill="${cols[1] || '#2a57c6'}" stroke="${INK}" stroke-width=".8"/><circle cx="${r1(C + s2[0])}" cy="${r1(s2[1])}" r="4" fill="none" stroke="#fffaf0" stroke-width=".8" stroke-dasharray="1.5 1.2"/>`;
        break;
      }
      case 'beads': {
        hemPoints(sh, 4.5).forEach((p, i) => { main += `<circle cx="${r1(p[0])}" cy="${r1(p[1] - 2.5)}" r="1.5" fill="${i % 2 ? '#fffaf0' : '#f2c14e'}" stroke="${INK}" stroke-width=".35"/>`; });
        npts.forEach((p, i) => { if (i % 1 === 0) neck += `<circle cx="${r1(p[0])}" cy="${r1(p[1] + 2)}" r="1.5" fill="${i % 2 ? '#fffaf0' : '#f2c14e'}" stroke="${INK}" stroke-width=".35"/>`; });
        break;
      }
      case 'fringe': {
        const fc = mix(base, INK, 0.3);
        let d = '';
        hemPoints(sh, 3.2).forEach((p, i) => {
          const len = 11 + hash(i * 0.13, 2) * 4, sway = (hash(i * 0.29, 4) - 0.5) * 3;
          d += `M${r1(p[0])} ${r1(p[1])} q${r1(sway / 2)} ${r1(len / 2)} ${r1(sway)} ${r1(len)} `;
        });
        main += `<path d="${d}" fill="none" stroke="${fc}" stroke-width="1.5" stroke-linecap="round"/>`;
        sh.hems.forEach(h => { main += `<path d="M${r1(C + h.x1)} ${r1(h.y)} L${r1(C + h.x2)} ${r1(h.y)}" stroke="${INK}" stroke-width="2" opacity=".5"/>`; });
        break;
      }
      default: break;
    }
    return { main, neck };
  }

  /* --------------------------------------------------------- form & hanger */
  function formSVG() {
    const torso = symPath([[12, 44], ['Q', 30, 44, 40, 54], ['Q', 44, 60, 40, 84], ['Q', 33, 104, 28, 118], ['Q', 36, 138, 34, 156], ['Q', 28, 166, 0, 166]]);
    return `<g class="form"><path d="M100 236 L70 254 M100 236 L130 254 M100 236 L100 256" stroke="${WOOD}" stroke-width="5" stroke-linecap="round"/>` +
      `<rect x="96.5" y="160" width="7" height="78" rx="2" fill="${WOOD}"/>` +
      `<rect x="91" y="24" width="18" height="26" rx="3" fill="${FORM_SHADE}" stroke="${INK}" stroke-width="1.5"/>` +
      `<path d="${torso}" fill="${FORM}" stroke="${INK}" stroke-width="1.8"/>` +
      `<path d="M100 48 V160" stroke="${FORM_SHADE}" stroke-width="1.5" stroke-dasharray="3 3"/>` +
      `<ellipse cx="100" cy="24" rx="11" ry="4.5" fill="${WOOD}" stroke="${INK}" stroke-width="1.5"/>` +
      `<circle cx="100" cy="17" r="3" fill="${WOOD}" stroke="${INK}" stroke-width="1.2"/></g>`;
  }
  function hangerBack(bottom) {
    if (bottom) return `<path d="M62 44 H138" stroke="${WOOD}" stroke-width="5" stroke-linecap="round"/>`;
    return `<path d="M58 57 Q100 31 142 57" fill="none" stroke="${WOOD}" stroke-width="5" stroke-linecap="round"/>`;
  }
  function hangerFront(bottom) {
    const hook = `<path d="M100 ${bottom ? 42 : 40} V33 C100 25 108 24 108 17 C108 10 101 8 97 11" fill="none" stroke="${METAL}" stroke-width="2.6" stroke-linecap="round"/>`;
    if (!bottom) return hook;
    return hook + `<rect x="68" y="40" width="7" height="10" rx="1.5" fill="${METAL}" stroke="${INK}" stroke-width=".8"/><rect x="125" y="40" width="7" height="10" rx="1.5" fill="${METAL}" stroke="${INK}" stroke-width=".8"/>`;
  }

  /* -------------------------------------------------------------- garment */
  function garment(g, opts) {
    opts = opts || {};
    const id = 'te' + (++uid);
    const col = opt('color', g.color), fab = opt('fabric', g.fabric);
    const base = col.hex, ink = inkFor(base);
    const sh = buildShape(g);
    const printOpt = byId(D.options.print, g.print) || D.options.print[0];
    const trimOpt = byId(D.options.trim, g.trim) || D.options.trim[0];
    const printKind = printOpt.draw || printOpt.id;
    const bottom = g.type === 'skirt' || g.type === 'trousers';
    const hanger = opts.mode === 'hanger';
    const dy = hanger && bottom ? -70 : 0;

    let defs = '';
    const pat = printKind !== 'none' ? printPattern(id + 'p', printKind, base, ink, g.customPrint) : '';
    defs += pat;
    const tex = texturePattern(id + 't', fab.texture);
    defs += tex;
    defs += shadingDefs(id, fab);
    sh.parts.forEach((p, i) => { defs += `<clipPath id="${id}c${i}"><path d="${p.d}"/></clipPath>`; });
    const fl = flawLayers(sh, g, id);
    defs += `<mask id="${id}m" maskUnits="userSpaceOnUse" x="-20" y="-20" width="240" height="320"><rect x="-20" y="-20" width="240" height="320" fill="#fff"/>` +
      `${sh.neck && sh.neck.cut ? `<path d="${sh.neck.cut}" fill="#000"/>` : ''}${fl.holes}</mask>`;

    const overlay = () =>
      (pat ? `<rect width="200" height="265" fill="url(#${id}p)"/>` : '') +
      (tex ? `<rect width="200" height="265" fill="url(#${id}t)"/>` : '') +
      `<rect width="200" height="265" fill="url(#${id}s)"/>` +
      (fab.sheen > 0.3 ? `<rect width="200" height="265" fill="url(#${id}h)"/>` : '') +
      (fab.texture === 'pile' ? `<rect width="200" height="265" fill="url(#${id}v)"/>` : '');

    const shadeLine = mix(base, INK, 0.45);
    let parts = '';
    sh.parts.forEach((p, i) => {
      parts += `<path d="${p.d}" fill="${base}"/><g clip-path="url(#${id}c${i})">${overlay()}`;
      if (p.role === 'body') {
        if (sh.folds.length) parts += `<path d="${sh.folds.join(' ')}" fill="none" stroke="${shadeLine}" stroke-width="1.4" stroke-linecap="round" opacity=".45"/>`;
        if (sh.details.length) parts += `<path d="${sh.details.join(' ')}" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round" opacity=".75"/>`;
        if (sh.pockets) parts += `<path d="${sh.pockets}" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`;
        if (fab.texture === 'twill') {
          let st = '';
          sh.hems.forEach(h => { st += `M${r1(C + h.x1)} ${r1(h.y - 4)} L${r1(C + h.x2)} ${r1(h.y - 4)} `; });
          parts += `<path d="${st}" stroke="#e2a52b" stroke-width=".9" stroke-dasharray="2 1.6"/>`;
        }
        parts += fl.inner;
        if (sh.neck && sh.neck.edge) parts += `<path d="${sh.neck.edge}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>`;
      }
      parts += `</g><path d="${p.d}" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`;
    });
    sh.lapels.forEach(d => { parts += `<path d="${d}" fill="${mix(base, INK, 0.18)}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`; });
    const trims = trimLayers(trimOpt.draw || trimOpt.id, sh, g, base);

    const label = esc(g.name || 'Garment');
    const body = `<g transform="translate(0 ${dy})"><g mask="url(#${id}m)">${parts}${fl.over}${trims.main}</g>${trims.neck}</g>`;
    return `<svg class="${opts.cls || 'garment'}" viewBox="0 0 200 265" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs>` +
      (hanger ? hangerBack(bottom) : formSVG()) + body + (hanger ? hangerFront(bottom) : '') + '</svg>';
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
    coin: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.2c-.6-.8-1.6-1.2-2.8-1.2-1.6 0-2.8.8-2.8 2s1.2 1.7 2.8 2 2.8.8 2.8 2-1.2 2-2.8 2c-1.2 0-2.3-.4-2.9-1.3M12 6.5v11"/>',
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
