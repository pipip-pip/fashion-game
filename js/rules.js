/*
  Thread Empire: rules
  ====================
  Pricing, style scoring, shoppers and the daily cycle. This file never touches
  the page, so it also runs in Node (see tools/simulate.js).

  Functions that change the game return { ok, msg }.
  Functions that take `rng` accept any () => number in [0, 1); Math.random is the default.

  Extension hooks (for eras, staff, rivals and similar later features):
    TE_Rules.on('value',    (value, garment, state) => newValue)
    TE_Rules.on('match',    (match, shopper, garment, state) => newMatch)
    TE_Rules.on('dayStart', (state, rng, events) => {})
*/
var TE_Rules = (function () {
  'use strict';
  const D = TE_DATA;
  const B = D.balance;
  const STYLES = D.styles.map(s => s.id);
  const SHAPE_PROPS = ['neckline', 'sleeves', 'length', 'fit'];
  const DESIGN_PROPS = ['neckline', 'sleeves', 'length', 'fit', 'color', 'print', 'trim'];
  const GRID = 64;
  const hooks = { value: [], match: [], dayStart: [] };

  /* ------------------------------------------------------------ helpers */
  const ok = (msg, extra) => Object.assign({ ok: true, msg: msg || '' }, extra || {});
  const fail = msg => ({ ok: false, msg: msg });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function seeded(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rnd = (rng, a, b) => a + (b - a) * rng();
  const pick = (rng, list) => list[Math.floor(rng() * list.length)];
  function weighted(rng, list, wf) {
    wf = wf || (x => (x.weight == null ? 1 : x.weight));
    let total = 0;
    const ws = list.map(x => { const w = Math.max(0, wf(x) || 0); total += w; return w; });
    if (total <= 0) return list[0];
    let r = rng() * total;
    for (let i = 0; i < list.length; i++) { r -= ws[i]; if (r < 0) return list[i]; }
    return list[list.length - 1];
  }
  function fill(text, vars) {
    return String(text).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  }

  /* ------------------------------------------------------------ lookups */
  function byId(list, id) { for (const x of list) if (x.id === id) return x; return null; }
  function type(id) { return byId(D.types, id) || D.types[0]; }
  function opt(group, id) { return D.options[group] ? byId(D.options[group], id) : null; }
  function optOr(group, id) { return opt(group, id) || D.options[group][0]; }
  function rarity(id) { return byId(D.rarities, id) || D.rarities[0]; }
  function flaw(id) { return byId(D.flaws, id) || D.flaws[0]; }
  function style(id) { return byId(D.styles, id) || D.styles[0]; }
  function level(state) { return D.levels[clamp(state.level, 0, D.levels.length - 1)]; }
  function trend(state) { return byId(D.trends, state.trend) || D.trends[0]; }
  function customer(id) { return byId(D.customers, id) || D.customers[0]; }
  function applies(typeId, prop) { return SHAPE_PROPS.indexOf(prop) === -1 || type(typeId).props.indexOf(prop) !== -1; }

  function isUnlocked(o, state) {
    if (!o) return false;
    const u = o.unlock;
    if (u == null) return true;
    if (typeof u === 'number') return state.level >= u;
    if (u.level != null && state.level < u.level) return false;
    if (u.era && ((state.eras && state.eras.unlocked) || []).indexOf(u.era) === -1) return false;
    return true;
  }
  function unlockText(o) {
    const u = o && o.unlock;
    if (u == null) return '';
    const lv = typeof u === 'number' ? u : u.level;
    let t = lv != null && D.levels[lv] ? D.levels[lv].name : '';
    if (u.era) { const e = byId(D.eras, u.era); t += (t ? ' + ' : '') + (e ? e.name : u.era); }
    return t;
  }
  function unlocksAt(levelIndex) {
    const out = [];
    Object.keys(D.options).forEach(g => D.options[g].forEach(o => {
      const lv = typeof o.unlock === 'number' ? o.unlock : (o.unlock && o.unlock.level);
      if (lv === levelIndex) out.push(o.name + (g === 'print' || g === 'trim' || g === 'fabric' ? '' : ' ' + g));
    }));
    D.customers.forEach(c => { if ((c.minLevel || 0) === levelIndex && levelIndex > 0) out.push(c.name.toLowerCase() + ' shoppers'); });
    return out;
  }
  function on(kind, fn) { if (hooks[kind]) hooks[kind].push(fn); }

  /* ------------------------------------------------------------ garments */
  function blankGrid() { const a = []; for (let i = 0; i < GRID; i++) a.push(''); return a; }
  const gridKey = grid => (grid || []).join(',');
  function designOf(g) {
    const d = { type: g.type, fabric: g.fabric, customPrint: (g.customPrint || blankGrid()).slice() };
    DESIGN_PROPS.forEach(p => { d[p] = g[p] == null ? null : g[p]; });
    return d;
  }
  function firstUnlocked(group, state) {
    return (D.options[group].find(o => !state || isUnlocked(o, state)) || D.options[group][0]).id;
  }
  function defaultDesign(typeId, fabricId, state) {
    const d = { type: typeId, fabric: fabricId || firstUnlocked('fabric', state), customPrint: blankGrid(),
      color: firstUnlocked('color', state), print: 'none', trim: 'none' };
    const pref = { neckline: 'round', sleeves: 'short', length: 'mid', fit: 'relaxed' };
    SHAPE_PROPS.forEach(p => { d[p] = applies(typeId, p) ? (opt(p, pref[p]) ? pref[p] : firstUnlocked(p, state)) : null; });
    if (!opt('print', 'none')) d.print = firstUnlocked('print', state);
    if (!opt('trim', 'none')) d.trim = firstUnlocked('trim', state);
    return d;
  }
  function normalizeDesign(d, state) {
    SHAPE_PROPS.forEach(p => {
      if (!applies(d.type, p)) d[p] = null;
      else if (d[p] == null || !opt(p, d[p])) d[p] = defaultDesign(d.type, d.fabric, state)[p];
    });
    return d;
  }
  function autoName(g) {
    const t = type(g.type);
    const noun = (t.names && t.names[g.length]) || t.name;
    return optOr('color', g.color).name + ' ' + optOr('fabric', g.fabric).name + ' ' + noun;
  }
  function rollRarity(state, rng) {
    return weighted(rng, D.rarities, r => r.odds * (r.collectorMult > 1 ? 1 + state.level * B.rarerPerLevel : 1)).id;
  }
  function makeGarment(state, rng, o) {
    o = o || {};
    rng = rng || Math.random;
    const rar = o.rarity || rollRarity(state, rng);
    const t = o.type ? type(o.type) : weighted(rng, D.types);
    const fab = o.fabric || weighted(rng, D.options.fabric, f => (f.weight == null ? 1 : f.weight) * (rar === 'designer' && f.luxury ? 4 : 1)).id;
    const g = { id: 'g' + (state.nextId++), type: t.id, name: '', fabric: fab, customPrint: blankGrid(),
      flaws: [], rarity: rar, rarityKnown: false, origin: o.origin || 'thrift', paid: 0, price: 0,
      alterations: 0, repairs: 0, bornDay: state.day };
    DESIGN_PROPS.forEach(p => { g[p] = applies(t.id, p) ? weighted(rng, D.options[p]).id : null; });
    const n = o.flawCount != null ? o.flawCount : (rng() < B.flawChance ? (rng() < B.secondFlawChance ? 2 : 1) : 0);
    for (let i = 0; i < n; i++) g.flaws.push({ id: weighted(rng, D.flaws).id, seed: rng() });
    g.original = designOf(g);
    g.name = autoName(g);
    return g;
  }
  function sanitize(g) {
    if (!byId(D.types, g.type)) g.type = D.types[0].id;
    if (!opt('fabric', g.fabric)) g.fabric = D.options.fabric[0].id;
    DESIGN_PROPS.forEach(p => {
      if (!applies(g.type, p)) g[p] = null;
      else if (!opt(p, g[p])) g[p] = D.options[p][0].id;
    });
    if (!Array.isArray(g.customPrint) || g.customPrint.length !== GRID) g.customPrint = blankGrid();
    g.customPrint = g.customPrint.map(c => (c && opt('color', c) ? c : ''));
    g.flaws = (g.flaws || []).filter(f => f && byId(D.flaws, f.id));
    if (!byId(D.rarities, g.rarity)) g.rarity = D.rarities[0].id;
    if (!g.original) g.original = designOf(g);
    if (!g.name) g.name = autoName(g);
    g.price = Math.max(0, Math.round(g.price || 0));
    return g;
  }

  /* -------------------------------------------------------------- styles */
  function styleScores(g) {
    const s = {};
    STYLES.forEach(id => { s[id] = 0; });
    const add = o => { if (o && o.style) for (const k in o.style) if (k in s) s[k] += o.style[k]; };
    add(type(g.type));
    add(opt('fabric', g.fabric));
    DESIGN_PROPS.forEach(p => { if (applies(g.type, p) && g[p] != null) add(opt(p, g[p])); });
    return s;
  }
  function styleShares(g) {
    const s = styleScores(g);
    let t = 0;
    for (const k in s) t += s[k];
    const out = {};
    for (const k in s) out[k] = t > 0 ? s[k] / t : 1 / STYLES.length;
    return out;
  }
  function dominantStyle(g) {
    const s = styleShares(g);
    let best = STYLES[0];
    STYLES.forEach(k => { if (s[k] > s[best]) best = k; });
    return best;
  }

  /* --------------------------------------------------------------- value */
  function trendInfo(g, state) {
    const tr = trend(state);
    const styleHit = dominantStyle(g) === tr.style;
    const matched = [];
    for (const k in tr.tags || {}) {
      if (k !== 'type' && k !== 'fabric' && !applies(g.type, k)) continue;
      const v = k === 'type' ? g.type : g[k];
      if (v != null && tr.tags[k].indexOf(v) !== -1) matched.push(k);
    }
    const tags = Math.min(matched.length, B.trendMaxTags);
    return { trend: tr, styleHit, tags, matched, mult: 1 + (styleHit ? B.trendStyleBonus : 0) + tags * B.trendTagBonus };
  }
  function flawMult(g) { return (g.flaws || []).reduce((m, f) => m * flaw(f.id).valueMult, 1); }
  function changedProps(g) {
    const o = g.original;
    if (!o) return 0;
    let n = 0;
    DESIGN_PROPS.forEach(p => { if (applies(g.type, p) && g[p] !== o[p]) n++; });
    if (g.print === 'custom' && o.print === 'custom' && gridKey(g.customPrint) !== gridKey(o.customPrint)) n++;
    if (g.fabric !== o.fabric) n++;
    return n;
  }
  function integrity(g) { return Math.max(0, 1 - B.alterPenalty * changedProps(g)); }
  function baseValue(g) {
    let v = type(g.type).baseValue * (optOr('fabric', g.fabric).valueMult || 1);
    DESIGN_PROPS.forEach(p => {
      if (applies(g.type, p) && g[p] != null) { const o = opt(p, g[p]); if (o && o.value) v += o.value; }
    });
    return v;
  }
  function estimate(g, state, o) {
    o = o || {};
    const shares = styleShares(g);
    let top = 0;
    for (const k in shares) top = Math.max(top, shares[k]);
    const appeal = B.appealBase + B.appealPerShare * top;
    const fm = flawMult(g);
    const rar = o.assumeCommon ? D.rarities[0] : rarity(g.rarity);
    const premium = (rar.collectorMult - 1) * integrity(g);
    const ti = trendInfo(g, state);
    const origin = g.origin === 'original' ? 1 + B.originalBonus : 1;
    const base = baseValue(g);
    let v = base * appeal * fm * (1 + premium) * ti.mult * origin;
    hooks.value.forEach(fn => { const r = fn(v, g, state); if (typeof r === 'number' && isFinite(r)) v = r; });
    return { value: Math.max(1, Math.round(v)), base, appeal, flawMult: fm, premium, trend: ti, origin, top };
  }
  const value = (g, state, o) => estimate(g, state, o).value;

  /* --------------------------------------------------------------- thrift */
  function thriftPrice(g, rng) {
    const t = type(g.type), f = optOr('fabric', g.fabric);
    const p = rnd(rng, t.thriftPrice[0], t.thriftPrice[1]) * (f.thriftMult || 1) * (1 - B.thriftFlawDiscount * g.flaws.length);
    return Math.max(2, Math.round(p));
  }
  function fillThrift(state, rng) {
    state.thrift = [];
    for (let i = 0; i < B.thriftRailSize; i++) {
      const g = makeGarment(state, rng);
      state.thrift.push({ g, price: thriftPrice(g, rng), haggled: false, inspected: false });
    }
  }
  function spend(state, amount) { state.money -= amount; state.today.spent += amount; }

  function inspect(state, i) {
    const it = state.thrift[i];
    if (!it) return fail('That piece is gone.');
    if (it.inspected) return fail('You already inspected it.');
    if (state.hours < B.inspectHours) return fail('Not enough hours left today.');
    state.hours -= B.inspectHours;
    it.inspected = true;
    it.g.rarityKnown = true;
    const r = rarity(it.g.rarity);
    return ok(r.id === 'common' ? 'A common piece. Honest, but nothing special.' : 'Look at that label: ' + r.name.toLowerCase() + '!');
  }
  function haggle(state, i, rng) {
    rng = rng || Math.random;
    const it = state.thrift[i];
    if (!it) return fail('That piece is gone.');
    if (it.haggled) return fail('The seller will not haggle again.');
    it.haggled = true;
    if (rng() < B.haggleChance) {
      it.price = Math.max(1, Math.round(it.price * (1 - B.haggleDiscount)));
      return ok('Deal! The price drops to $' + it.price + '.', { success: true });
    }
    it.price = Math.ceil(it.price * (1 + B.haggleRaise));
    return { ok: false, success: false, msg: 'The seller is offended. The price goes up to $' + it.price + '.' };
  }
  function buy(state, i) {
    const it = state.thrift[i];
    if (!it) return fail('That piece is gone.');
    if (state.money < it.price) return fail('You need $' + it.price + ' for that.');
    spend(state, it.price);
    it.g.paid = it.price;
    it.g.rarityKnown = true;
    state.stock.push(it.g);
    state.thrift.splice(i, 1);
    const r = rarity(it.g.rarity);
    return ok('Bought the ' + it.g.name + (r.id === 'common' ? '.' : '. It is ' + r.name.toLowerCase() + '!'));
  }
  function buyCloth(state, fabricId) {
    const f = opt('fabric', fabricId);
    if (!f) return fail('Unknown fabric.');
    if (!isUnlocked(f, state)) return fail(f.name + ' unlocks at the ' + unlockText(f) + '.');
    if (state.money < f.clothPrice) return fail('You need $' + f.clothPrice + '.');
    spend(state, f.clothPrice);
    state.cloth[f.id] = (state.cloth[f.id] || 0) + 1;
    return ok('Bought 1 unit of ' + f.name.toLowerCase() + '.');
  }

  /* --------------------------------------------------------------- studio */
  function find(state, gid) {
    let i = state.stock.findIndex(g => g.id === gid);
    if (i >= 0) return { g: state.stock[i], list: state.stock, i, where: 'stock' };
    i = state.shopRail.findIndex(g => g.id === gid);
    if (i >= 0) return { g: state.shopRail[i], list: state.shopRail, i, where: 'rail' };
    return null;
  }
  function repair(state, gid, idx) {
    const f = find(state, gid);
    if (!f) return fail('Piece not found.');
    const fl = f.g.flaws[idx];
    if (!fl) return fail('Nothing to repair there.');
    const d = flaw(fl.id);
    if (state.hours < B.repairHours) return fail('Not enough hours left today.');
    if (state.money < d.repairCost) return fail('You need $' + d.repairCost + ' for that repair.');
    state.hours -= B.repairHours;
    spend(state, d.repairCost);
    f.g.flaws.splice(idx, 1);
    f.g.repairs = (f.g.repairs || 0) + 1;
    return ok(d.name + ' repaired.');
  }
  function redesignQuote(g, draft) {
    const items = [];
    DESIGN_PROPS.forEach(p => {
      if (!applies(g.type, p)) return;
      if (draft[p] !== g[p]) {
        const o = opt(p, draft[p]);
        items.push({ prop: p, from: g[p], to: draft[p], cost: o ? o.cost || 0 : 0 });
      } else if (p === 'print' && g.print === 'custom' && gridKey(draft.customPrint) !== gridKey(g.customPrint)) {
        items.push({ prop: 'print', from: 'custom', to: 'custom', cost: optOr('print', 'custom').cost || 0, repaint: true });
      }
    });
    return { items, money: items.reduce((a, b) => a + b.cost, 0), hours: items.length ? B.redesignHours : 0 };
  }
  function designProblem(d, state, props) {
    for (const p of props) {
      if (!applies(d.type, p) || d[p] == null) continue;
      const o = opt(p, d[p]);
      if (!o) return 'Unknown ' + p + '.';
      if (!isUnlocked(o, state)) return o.name + ' unlocks at the ' + unlockText(o) + '.';
    }
    if (d.print === 'custom' && props.indexOf('print') !== -1 && !d.customPrint.some(c => c)) return 'Paint at least one square of your print first.';
    return null;
  }
  function applyRedesign(state, gid, draft) {
    const f = find(state, gid);
    if (!f) return fail('Piece not found.');
    const q = redesignQuote(f.g, draft);
    if (!q.items.length) return fail('Change something first.');
    const problem = designProblem(draft, state, q.items.map(x => x.prop));
    if (problem) return fail(problem);
    if (state.hours < q.hours) return fail('Not enough hours left today.');
    if (state.money < q.money) return fail('You need $' + q.money + ' for these changes.');
    DESIGN_PROPS.forEach(p => { if (applies(f.g.type, p)) f.g[p] = draft[p]; });
    f.g.customPrint = draft.customPrint.slice();
    state.hours -= q.hours;
    spend(state, q.money);
    f.g.alterations = (f.g.alterations || 0) + 1;
    return ok('Redesign applied.');
  }
  function clothYield(g) {
    const loss = (g.flaws || []).reduce((a, f) => a + (flaw(f.id).clothLoss || 0), 0);
    return Math.max(1, type(g.type).cloth - loss);
  }
  function takeApart(state, gid) {
    const f = find(state, gid);
    if (!f) return fail('Piece not found.');
    if (state.hours < B.takeApartHours) return fail('Not enough hours left today.');
    const n = clothYield(f.g);
    state.hours -= B.takeApartHours;
    f.list.splice(f.i, 1);
    state.cloth[f.g.fabric] = (state.cloth[f.g.fabric] || 0) + n;
    return ok('You unpicked the ' + f.g.name + ' and saved ' + n + ' ' + optOr('fabric', f.g.fabric).name.toLowerCase() + ' cloth.');
  }
  function sewQuote(d) {
    const p = opt('print', d.print), tr = opt('trim', d.trim);
    const money = B.sewMoneyCost + (p && d.print !== 'none' ? p.cost || 0 : 0) + (tr && d.trim !== 'none' ? tr.cost || 0 : 0);
    return { money, cloth: type(d.type).cloth, fabric: d.fabric, hours: B.sewHours };
  }
  function sewNew(state, d, name) {
    const q = sewQuote(d);
    const fab = opt('fabric', d.fabric);
    if (!fab) return fail('Choose a fabric.');
    if (!isUnlocked(fab, state)) return fail(fab.name + ' unlocks at the ' + unlockText(fab) + '.');
    const problem = designProblem(d, state, DESIGN_PROPS);
    if (problem) return fail(problem);
    if ((state.cloth[d.fabric] || 0) < q.cloth) return fail('You need ' + q.cloth + ' units of ' + fab.name.toLowerCase() + ' cloth.');
    if (state.hours < q.hours) return fail('Sewing takes ' + q.hours + ' hours.');
    if (state.money < q.money) return fail('You need $' + q.money + ' for thread and trims.');
    state.cloth[d.fabric] -= q.cloth;
    state.hours -= q.hours;
    spend(state, q.money);
    const g = { id: 'g' + (state.nextId++), type: d.type, fabric: d.fabric, customPrint: d.customPrint.slice(), flaws: [],
      rarity: D.rarities[0].id, rarityKnown: true, origin: 'original', paid: q.money, price: 0, alterations: 0, repairs: 0, bornDay: state.day };
    DESIGN_PROPS.forEach(p => { g[p] = applies(d.type, p) ? d[p] : null; });
    g.original = designOf(g);
    g.name = (name && String(name).trim()) || autoName(g);
    state.stock.push(g);
    return ok('You sewed the ' + g.name + '.', { gid: g.id });
  }
  function rename(state, gid, name) {
    const f = find(state, gid);
    if (!f) return fail('Piece not found.');
    const n = String(name || '').trim().slice(0, 40);
    f.g.name = n || autoName(f.g);
    return ok();
  }

  /* ----------------------------------------------------------------- shop */
  const railCapacity = state => level(state).railSlots;
  function hang(state, gid) {
    const i = state.stock.findIndex(g => g.id === gid);
    if (i < 0) return fail('Piece not found.');
    if (state.shopRail.length >= railCapacity(state)) return fail('Your rail is full. Upgrade the shop for more space.');
    const g = state.stock.splice(i, 1)[0];
    if (!g.price) g.price = value(g, state);
    state.shopRail.push(g);
    return ok();
  }
  function unhang(state, gid) {
    const i = state.shopRail.findIndex(g => g.id === gid);
    if (i < 0) return fail('Piece not found.');
    state.stock.push(state.shopRail.splice(i, 1)[0]);
    return ok();
  }
  function setPrice(state, gid, p) {
    const f = find(state, gid);
    if (!f) return fail('Piece not found.');
    const n = Math.round(Number(p));
    if (!isFinite(n)) return fail('Type a number.');
    f.g.price = clamp(n, 1, 9999);
    return ok();
  }

  function shopperCount(state) { return level(state).shoppers + Math.floor(state.reputation / B.repPerExtraShopper); }
  function makeShopper(state, rng, used) {
    const pool = D.customers.filter(c => (c.minLevel || 0) <= state.level);
    const a = weighted(rng, pool);
    let name = pick(rng, D.shopperNames);
    for (let k = 0; k < 12 && used[name]; k++) name = pick(rng, D.shopperNames);
    used[name] = true;
    const wants = {};
    STYLES.forEach(s => { wants[s] = a.wants[s] || 0; });
    wants[pick(rng, STYLES)] += 0.5;
    return { id: 's' + Math.floor(rng() * 1e9), name, archetype: a.id, wants,
      budget: Math.round(rnd(rng, a.budget[0], a.budget[1]) * level(state).budgetMult),
      types: (a.types || []).slice(), lovesRarity: !!a.lovesRarity, seed: rng() };
  }
  function fillShoppers(state, rng) {
    const used = {};
    state.shoppers = [];
    const n = shopperCount(state);
    for (let i = 0; i < n; i++) state.shoppers.push(makeShopper(state, rng, used));
  }
  function topWants(sh) {
    const sorted = STYLES.slice().sort((a, b) => sh.wants[b] - sh.wants[a]);
    return sorted.filter((s, i) => i === 0 || (i === 1 && sh.wants[s] >= sh.wants[sorted[0]] * 0.6));
  }
  function similarity(sh, g) {
    const s = styleShares(g);
    let dot = 0, a = 0, b = 0;
    STYLES.forEach(k => { const w = sh.wants[k] || 0; dot += w * s[k]; a += w * w; b += s[k] * s[k]; });
    return a && b ? dot / Math.sqrt(a * b) : 0;
  }
  function match(sh, g, state) {
    let m = clamp((similarity(sh, g) - B.matchFloor) / B.matchRange, 0, 1);
    if (sh.types && sh.types.indexOf(g.type) !== -1) m += B.typeBonus;
    const ti = trendInfo(g, state);
    if (ti.styleHit || ti.tags) m += B.trendShopperBonus;
    if (sh.lovesRarity && g.rarity !== 'common') m += B.collectorRarityBonus * integrity(g);
    m -= B.flawMatchPenalty * (g.flaws || []).length;
    hooks.match.forEach(fn => { const r = fn(m, sh, g, state); if (typeof r === 'number' && isFinite(r)) m = r; });
    return clamp(m, 0, 1);
  }
  function willingToPay(sh, g, state, m) {
    if (m == null) m = match(sh, g, state);
    return Math.round(value(g, state) * (B.wtpBase + B.wtpPerMatch * m) * (1 + state.reputation * B.wtpPerRep));
  }
  function quote(rng, kind, vars) { return fill(pick(rng, D.quotes[kind]), vars || {}); }

  function decide(sh, state, rng, soldOut) {
    const rail = state.shopRail;
    const styleWord = style(topWants(sh)[0]).name.toLowerCase();
    if (!rail.length) {
      if (soldOut) return { kind: 'soldout', quote: quote(rng, 'soldOut'), rep: 0 };
      return { kind: 'empty', quote: quote(rng, 'empty'), rep: B.rep.emptyRail };
    }
    const views = rail.map(g => {
      const m = match(sh, g, state);
      return { g, m, wtp: willingToPay(sh, g, state, m), price: g.price };
    });
    const cands = views.filter(v => v.m >= B.minMatchToBuy);
    const affordable = cands.filter(v => v.price <= sh.budget && v.price <= v.wtp);
    if (affordable.length) {
      let best = null, bestScore = -1;
      affordable.forEach(v => {
        const s = v.m + B.bargainWeight * (1 - v.price / Math.max(1, v.wtp));
        if (s > bestScore) { bestScore = s; best = v; }
      });
      const flawed = best.g.flaws.length > 0;
      let rep = best.m >= B.goodMatch ? B.rep.goodSale : B.rep.sale;
      if (flawed) rep += B.rep.flawedSale;
      const vars = { price: '$' + best.price, flaw: flawed ? flaw(best.g.flaws[0].id).name.toLowerCase() : '' };
      const kind = flawed ? 'boughtFlaw' : best.m >= B.goodMatch ? 'bought' : 'boughtOk';
      return { kind: 'sale', g: best.g, price: best.price, match: best.m, quote: quote(rng, kind, vars), rep };
    }
    if (cands.length) {
      const best = cands.reduce((a, b) => (b.m > a.m ? b : a));
      const vars = { price: '$' + best.price };
      const rep = best.price > best.wtp * B.gougeRatio ? B.rep.gouged : 0;
      if (best.price > sh.budget) return { kind: 'budget', g: best.g, quote: quote(rng, best.m >= B.goodMatch ? 'tooMuch' : 'overBudget', vars), rep };
      return { kind: 'value', g: best.g, quote: quote(rng, 'notWorth', vars), rep };
    }
    const flawedNear = views.find(v => v.g.flaws.length && v.m + B.flawMatchPenalty * v.g.flaws.length >= B.minMatchToBuy);
    if (flawedNear) return { kind: 'flaw', g: flawedNear.g, quote: quote(rng, 'flaw', { flaw: flaw(flawedNear.g.flaws[0].id).name.toLowerCase() }), rep: 0 };
    return { kind: 'style', quote: quote(rng, 'noMatch', { style: styleWord }), rep: 0 };
  }

  function openShop(state, rng) {
    rng = rng || Math.random;
    const lv = level(state);
    const report = { day: state.day, levelName: lv.name, lines: [], sales: [], revenue: 0, spent: state.today.spent,
      rent: lv.rent, repBefore: state.reputation, events: [], unsold: 0 };
    let repDelta = 0;
    const openedWith = state.shopRail.length;
    state.shoppers.forEach(sh => {
      const d = decide(sh, state, rng, openedWith > 0);
      repDelta += d.rep || 0;
      const line = { shopper: { name: sh.name, archetype: sh.archetype, seed: sh.seed, wants: topWants(sh) }, kind: d.kind, quote: d.quote,
        piece: d.g ? d.g.name : null };
      if (d.kind === 'sale') {
        const i = state.shopRail.indexOf(d.g);
        state.shopRail.splice(i, 1);
        state.money += d.price;
        report.revenue += d.price;
        line.price = d.price;
        report.sales.push({ name: d.g.name, price: d.price, paid: d.g.paid || 0, buyer: sh.name });
        state.stats.sold++;
        state.stats.revenue += d.price;
        if (d.price > state.stats.bestSale) { state.stats.bestSale = d.price; state.stats.bestSaleName = d.g.name; }
      }
      report.lines.push(line);
    });
    report.unsold = state.shopRail.length;
    state.money -= lv.rent;
    // Gains get smaller as reputation grows; losses always count in full.
    if (repDelta > 0) repDelta *= Math.max(B.repMinGain, 1 - state.reputation / B.repSoftCap);
    state.reputation = Math.round(clamp(state.reputation + repDelta, 0, B.maxReputation) * 10) / 10;
    report.repAfter = state.reputation;
    report.profit = report.revenue - report.spent - report.rent;
    startNextDay(state, rng, report.events);
    report.moneyAfter = state.money;
    const up = upgradeStatus(state);
    if (up.can) report.events.push({ kind: 'upgrade', text: 'You can now move up to a ' + up.next.name + '. Look in the Shop.' });
    state.history.push({ day: report.day, revenue: report.revenue, spent: report.spent, rent: report.rent,
      profit: report.profit, rep: report.repAfter, money: state.money, level: state.level });
    if (state.history.length > 120) state.history.shift();
    state.lastReport = report;
    state.reportSeen = false;
    return report;
  }

  /* ---------------------------------------------------------- day cycle */
  function pickTrend(state, rng) {
    const pool = D.trends.filter(t => t.id !== state.trend);
    return (pick(rng || Math.random, pool.length ? pool : D.trends)).id;
  }
  function fillDay(state, rng) { fillThrift(state, rng); fillShoppers(state, rng); }
  function canSewSomething(state) {
    if (state.money < B.sewMoneyCost) return false;
    return D.types.some(t => D.options.fabric.some(f => isUnlocked(f, state) && (state.cloth[f.id] || 0) >= t.cloth));
  }
  function needsHelp(state) {
    if (state.stock.length || state.shopRail.length || canSewSomething(state)) return false;
    const cheapest = state.thrift.reduce((m, it) => Math.min(m, it.price), Infinity);
    return state.money < cheapest;
  }
  function donate(state, rng, events) {
    const g = makeGarment(state, rng, { rarity: D.rarities[0].id, origin: 'gift', flawCount: rng() < 0.5 ? 1 : 0 });
    g.rarityKnown = true;
    state.stock.push(g);
    const who = pick(rng, D.neighbors);
    events.push({ kind: 'gift', text: who + ' drops off a ' + g.name + ': "' + quote(rng, 'gift') + '"' });
  }
  function downgrade(state, events) {
    if (state.level <= 0) return;
    state.level--;
    while (state.shopRail.length > railCapacity(state)) state.stock.push(state.shopRail.pop());
    events.push({ kind: 'downgrade', text: 'The rent was too much. You moved back to a ' + level(state).name + '.' });
  }
  function startNextDay(state, rng, events) {
    rng = rng || Math.random;
    events = events || [];
    state.day++;
    state.hours = B.hoursPerDay;
    state.today = { spent: 0 };
    state.trendDaysLeft--;
    if (state.trendDaysLeft <= 0) {
      state.trend = pickTrend(state, rng);
      state.trendDaysLeft = B.trendDays;
      const t = trend(state);
      events.push({ kind: 'trend', text: 'New trend: ' + t.name + '. ' + t.text });
    }
    if (state.money < 0) {
      state.debtDays++;
      if (state.debtDays >= B.debtDaysBeforeDowngrade && state.level > 0) { downgrade(state, events); state.debtDays = 0; }
      else events.push({ kind: 'debt', text: 'You are in debt. ' + (state.level > 0 ? 'After ' + B.debtDaysBeforeDowngrade + ' days in debt you lose the shop.' : 'Sell something soon!') });
    } else state.debtDays = 0;
    fillDay(state, rng);
    hooks.dayStart.forEach(fn => fn(state, rng, events));
    if (needsHelp(state)) donate(state, rng, events);
    return events;
  }

  function nextLevel(state) { return D.levels[state.level + 1] || null; }
  function upgradeStatus(state) {
    const n = nextLevel(state);
    if (!n) return { can: false, max: true };
    const needRep = Math.max(0, n.repNeeded - state.reputation);
    const needMoney = Math.max(0, n.upgradeCost - state.money);
    return { can: needRep === 0 && needMoney === 0, next: n, needRep, needMoney };
  }
  function upgrade(state, rng) {
    const st = upgradeStatus(state);
    if (!st.can) return fail(st.max ? 'You already run a fashion house.' : 'Not ready to move up yet.');
    state.money -= st.next.upgradeCost;
    state.level++;
    const used = {};
    state.shoppers.forEach(s => { used[s.name] = true; });
    while (state.shoppers.length < shopperCount(state)) state.shoppers.push(makeShopper(state, rng || Math.random, used));
    return ok('Welcome to your ' + st.next.name + '!');
  }

  return {
    STYLES, SHAPE_PROPS, DESIGN_PROPS, GRID,
    seeded, weighted, on, hooks,
    byId, type, opt, optOr, rarity, flaw, style, level, trend, customer, applies, isUnlocked, unlockText, unlocksAt,
    blankGrid, designOf, defaultDesign, normalizeDesign, autoName, makeGarment, sanitize,
    styleScores, styleShares, dominantStyle, trendInfo, flawMult, changedProps, integrity, baseValue, estimate, value,
    thriftPrice, fillThrift, inspect, haggle, buy, buyCloth,
    find, repair, redesignQuote, applyRedesign, clothYield, takeApart, sewQuote, sewNew, rename,
    railCapacity, hang, unhang, setPrice, shopperCount, makeShopper, fillShoppers, topWants, match, willingToPay, decide, openShop,
    pickTrend, fillDay, needsHelp, canSewSomething, startNextDay, nextLevel, upgradeStatus, upgrade
  };
})();
