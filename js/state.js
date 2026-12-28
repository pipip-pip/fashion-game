/*
  Thread Empire: game state, save and load
  ========================================
  The whole game is one plain object, saved as JSON in localStorage.
  Every storage call is wrapped in try/catch, so the game still runs when
  storage is blocked (private windows or some file:// setups). It just won't
  remember progress.
*/
var TE_State = (function () {
  'use strict';
  const D = TE_DATA, B = D.balance, R = TE_Rules;
  const KEY = 'threadEmpire.save';
  const VERSION = 1;

  function defaults() {
    return {
      version: VERSION,
      day: 1,
      money: B.startMoney,
      hours: B.hoursPerDay,
      reputation: B.startReputation,
      level: 0,
      trend: D.trends[0].id,
      trendDaysLeft: B.trendDays,
      nextId: 1,
      thrift: [],          // [{ g, price, haggled, inspected }]
      stock: [],           // owned pieces in the workroom
      shopRail: [],        // owned pieces for sale
      cloth: {},           // { fabricId: units }
      shoppers: [],
      today: { spent: 0 },
      stats: { sold: 0, revenue: 0, bestSale: 0, bestSaleName: '' },
      history: [],
      lastReport: null,
      reportSeen: true,
      tutorial: { done: false, step: 0 },
      debtDays: 0,
      // Prepared for later features; the current game keeps them empty.
      eras: { unlocked: [], current: null },        // Time Traveler
      staff: [], collections: [],                   // Fashion House
      rivals: { wins: 0, losses: 0, history: [] },  // Runway Rivals
      flags: {}
    };
  }

  function create(rng) {
    rng = rng || Math.random;
    const s = defaults();
    s.trend = R.pickTrend(s, rng);
    if (B.starterPiece) {
      const g = R.makeGarment(s, rng, { type: 'top', fabric: 'cotton', rarity: 'common', origin: 'gift', flawCount: 0 });
      g.flaws = [{ id: 'stain', seed: 0.37 }];
      g.rarityKnown = true;
      g.name = "Grandma's " + g.name;
      s.stock.push(g);
    }
    R.fillDay(s, rng);
    return s;
  }

  function migrate(s) {
    if (!s || typeof s !== 'object' || typeof s.version !== 'number') return null;
    const d = defaults();
    for (const k in d) if (!(k in s)) s[k] = d[k];
    ['money', 'hours', 'reputation', 'level', 'day', 'nextId', 'trendDaysLeft', 'debtDays'].forEach(k => {
      if (typeof s[k] !== 'number' || !isFinite(s[k])) s[k] = d[k];
    });
    s.level = Math.max(0, Math.min(D.levels.length - 1, s.level));
    if (!R.byId(D.trends, s.trend)) s.trend = D.trends[0].id;
    s.stock = (s.stock || []).map(R.sanitize);
    s.shopRail = (s.shopRail || []).map(R.sanitize);
    s.thrift = (s.thrift || []).filter(it => it && it.g).map(it => { R.sanitize(it.g); return it; });
    if (!s.shoppers || !s.shoppers.length) R.fillShoppers(s, Math.random);
    if (!s.thrift.length && !s.lastReport) R.fillThrift(s, Math.random);
    s.version = VERSION;
    return s;
  }

  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; }
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      return migrate(JSON.parse(raw));
    } catch (e) { return null; }
  }
  function clear() {
    try { localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ }
  }

  return { KEY, VERSION, defaults, create, migrate, save, load, clear };
})();
