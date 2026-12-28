/*
  Balance simulator: plays the game with simple bots, using the real rules.js.
    node tools/simulate.js              summary of 200 runs x 30 days, plus one sensible run day by day
    node tools/simulate.js 45 500       45 days, 500 runs
  Bots:
    sensible   inspects promising pieces, haggles, buys with a margin, repairs, redesigns toward the trend, prices at estimate
    careless   buys anything, never repairs, prices 20% over estimate, upgrades as soon as possible
*/
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { console, Math };
vm.createContext(ctx);
['js/data.js', 'js/rules.js', 'js/state.js'].forEach(f =>
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f }));
const D = ctx.TE_DATA, R = ctx.TE_Rules, S = ctx.TE_State, B = D.balance;

const DAYS = +process.argv[2] || 30;
const RUNS = +process.argv[3] || 200;

function owned(s) { return s.stock.length + s.shopRail.length; }
function clone(g) { return JSON.parse(JSON.stringify(g)); }

function bestRedesign(s, g) {
  const before = R.value(g, s);
  let best = null;
  R.DESIGN_PROPS.forEach(p => {
    if (!R.applies(g.type, p)) return;
    D.options[p].forEach(o => {
      if (o.id === g[p] || !R.isUnlocked(o, s) || o.id === 'custom') return;
      const d = R.designOf(g); d[p] = o.id;
      const t = Object.assign(clone(g), d);
      const gain = R.value(t, s) - before - (o.cost || 0);
      if (!best || gain > best.gain) best = { gain, draft: d };
    });
  });
  return best;
}

function playDay(s, rng, bot) {
  const careless = bot === 'careless';
  const up = R.upgradeStatus(s);
  if (up.can && (careless || s.money - up.next.upgradeCost >= up.next.rent * 4 + 20)) R.upgrade(s, rng);
  const reserve = careless ? 0 : R.level(s).rent + 4;
  const cap = R.railCapacity(s) + (careless ? 6 : 2);

  // Thrift
  if (!careless) {
    for (let i = 0; i < s.thrift.length && s.hours > 5; i++) {
      const it = s.thrift[i];
      const lux = R.optOr('fabric', it.g.fabric).luxury || it.g.type === 'jacket' || it.g.type === 'dress';
      if (lux && !it.inspected) R.inspect(s, i);
    }
  }
  for (let guard = 0; guard < 10 && owned(s) < cap; guard++) {
    let bestI = -1, bestM = -Infinity;
    s.thrift.forEach((it, i) => {
      const g = clone(it.g); g.flaws = [];
      const repair = it.g.flaws.reduce((a, f) => a + R.flaw(f.id).repairCost, 0);
      const m = R.value(g, s, { assumeCommon: !it.inspected }) - it.price - repair;
      if (m > bestM) { bestM = m; bestI = i; }
    });
    if (bestI < 0) break;
    const it = s.thrift[bestI];
    if (!careless && !it.haggled && it.price >= 6) R.haggle(s, bestI, rng);
    if (!careless && bestM < 5) break;
    if (s.money - it.price < reserve) break;
    R.buy(s, bestI);
  }

  // Studio
  if (!careless) {
    const pieces = s.stock.concat(s.shopRail);
    pieces.forEach(g => {
      while (g.flaws.length && s.hours > 0 && s.money > R.flaw(g.flaws[0].id).repairCost + reserve) R.repair(s, g.id, 0);
    });
    pieces.forEach(g => {
      if (g.rarity !== 'common' || s.hours < 1) return;
      const b = bestRedesign(s, g);
      if (b && b.gain >= 3 && s.money > reserve + 10) R.applyRedesign(s, g.id, b.draft);
    });
  }

  // Shop
  const maxBudget = Math.max.apply(null, s.shoppers.map(x => x.budget));
  const stock = s.stock.slice().sort((a, b) => R.value(b, s) - R.value(a, s));
  stock.forEach(g => {
    if (s.shopRail.length < R.railCapacity(s)) R.hang(s, g.id);
  });
  s.shopRail.forEach(g => {
    if (g.listed == null) g.listed = s.day;
    const age = s.day - g.listed;                       // sensible players mark down slow sellers
    const f = careless ? 1.2 : Math.max(0.6, 1 - 0.12 * age);
    let p = Math.round(R.value(g, s) * f);
    if (!careless) p = Math.min(p, maxBudget);          // nobody today can pay more than this
    R.setPrice(s, g.id, Math.max(1, p));
  });
  return R.openShop(s, rng);
}

function run(seed, bot, log) {
  const rng = R.seeded(seed);
  const s = S.create(rng);
  const out = { gifts: 0, minMoney: Infinity, levelDay: [], days: [] };
  for (let d = 1; d <= DAYS; d++) {
    const lv = s.level;
    const r = playDay(s, rng, bot);
    out.gifts += r.events.filter(e => e.kind === 'gift').length;
    out.minMoney = Math.min(out.minMoney, s.money);
    if (s.level > lv) out.levelDay[s.level] = d;
    out.days.push({ d, money: s.money, rep: s.reputation, level: s.level, sold: r.sales.length, shoppers: r.lines.length, profit: r.profit });
    if (log) console.log(`day ${String(d).padStart(2)}  $${String(s.money).padStart(5)}  rep ${String(s.reputation).padStart(3)}  ${D.levels[s.level].name.padEnd(13)} sold ${r.sales.length}/${r.lines.length}  profit ${String(r.profit).padStart(4)}  ${r.events.map(e => e.kind).join(',')}`);
  }
  out.final = s;
  return out;
}

function pct(arr, p) { const a = arr.slice().sort((x, y) => x - y); return a[Math.floor(p * (a.length - 1))]; }

if (process.argv.includes('--stalled')) {
  // Print the first sensible run that is still at the Market stall at the end
  for (let i = 0; i < RUNS; i++) {
    const r = run(1000 + i, 'sensible', false);
    if (r.final.level === 0) {
      console.log(`Stalled run, seed ${1000 + i}`);
      const again = run(1000 + i, 'sensible', true).final;
      console.log('rail:', again.shopRail.map(g => `${g.name} $${g.price} (worth ${R.value(g, again)})`).join('; '));
      console.log('stock:', again.stock.length);
      break;
    }
  }
  process.exit(0);
}
console.log(`\nSensible bot, seed 1, ${DAYS} days\n`);
run(1, 'sensible', true);

['sensible', 'careless'].forEach(bot => {
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(run(1000 + i, bot, false));
  const at = d => runs.map(r => r.days[Math.min(d, DAYS) - 1]);
  console.log(`\n== ${bot} bot: ${RUNS} runs ==`);
  [10, 20, DAYS].forEach(d => {
    const rows = at(d);
    const lv = rows.map(x => x.level);
    console.log(`day ${d}: money p10/p50/p90 ${pct(rows.map(x => x.money), .1)}/${pct(rows.map(x => x.money), .5)}/${pct(rows.map(x => x.money), .9)}` +
      `  rep p50 ${pct(rows.map(x => x.rep), .5)}  levels ` + D.levels.map((L, i) => `${L.id}:${lv.filter(x => x === i).length}`).join(' '));
  });
  const reach = i => runs.map(r => r.levelDay[i]).filter(Boolean);
  for (let i = 1; i < D.levels.length; i++) {
    const r = reach(i);
    console.log(`  reached ${D.levels[i].name}: ${r.length}/${RUNS} runs, median day ${r.length ? pct(r, .5) : '-'}`);
  }
  console.log(`  runs needing a neighbour's gift: ${runs.filter(r => r.gifts).length}  runs ever in debt: ${runs.filter(r => r.minMoney < 0).length}`);
  const sellRate = runs.reduce((a, r) => a + r.days.reduce((b, x) => b + x.sold, 0), 0) / runs.reduce((a, r) => a + r.days.reduce((b, x) => b + x.shoppers, 0), 0);
  console.log(`  shoppers who bought: ${(sellRate * 100).toFixed(0)}%`);
});
