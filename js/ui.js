/*
  Thread Empire: screens and input
  ================================
  Rendering rebuilds each region from the state with template strings. A click
  is routed by its data-act attribute to a function in ACTIONS. Focus is restored
  by data-key, so keyboard players keep their place after every redraw.
*/
(function () {
  'use strict';
  const D = TE_DATA, R = TE_Rules, S = TE_State, W = TE_Draw, B = D.balance;
  const icon = W.icon;

  let state = S.load();
  if (!state) state = S.create();

  const ui = {
    screen: 'thrift',
    modal: null,          // { kind: 'confirm', title, text, yes, onYes }
    studio: null,         // { mode: 'edit'|'sew', gid, draft, hist, paint, name }
    tutorialOpen: !state.tutorial.done && state.day === 1,
    saveFailed: false,
    dragPaint: false,
    toastTimer: 0
  };

  /* ------------------------------------------------------------- helpers */
  const $ = sel => document.querySelector(sel);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n));
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const clone = o => JSON.parse(JSON.stringify(o));
  const PROP_LABEL = { neckline: 'Neckline', sleeves: 'Sleeves', length: 'Length', fit: 'Fit', fabric: 'Fabric', color: 'Colour', print: 'Print', trim: 'Trim', type: 'Garment' };
  const optName = (group, id) => { const o = R.opt(group, id); return o ? o.name : '-'; };
  const allPieces = () => state.stock.concat(state.shopRail);
  const onRail = g => state.shopRail.indexOf(g) !== -1;

  function toast(msg, bad) {
    if (!msg) return;
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'show' + (bad ? ' bad' : '');
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => { el.className = ''; }, 3600);
  }
  function commit() {
    if (!S.save(state) && !ui.saveFailed) {
      ui.saveFailed = true;
      setTimeout(() => toast('This browser is blocking storage, so progress will not be saved.', true), 50);
    }
    render();
  }
  function act(res) { if (res && res.msg) toast(res.msg, !res.ok); commit(); return res; }
  function confirmBox(title, text, yes, onYes) { ui.modal = { kind: 'confirm', title, text, yes, onYes }; render(); }

  /* -------------------------------------------------------- shared bits */
  function styleBars(g, compact) {
    const sh = R.styleShares(g), pts = R.styleScores(g);
    if (compact) {
      const dom = R.style(R.dominantStyle(g));
      return `<div class="stack" role="img" aria-label="Mostly ${esc(dom.name)}">` +
        D.styles.map(s => `<span style="width:${(sh[s.id] * 100).toFixed(1)}%;background:${s.color}"></span>`).join('') +
        `</div><small class="stack-label">Mostly ${esc(dom.name)}</small>`;
    }
    return '<div class="bars">' + D.styles.map(s =>
      `<div class="bar"><span class="bl">${esc(s.name)}</span><span class="bt"><span class="bf" style="width:${Math.round(sh[s.id] * 100)}%;background:${s.color}"></span></span><span class="bv">${pts[s.id]} pt${pts[s.id] === 1 ? '' : 's'}</span></div>`
    ).join('') + '</div>';
  }
  function trendBadge(g) {
    const ti = R.trendInfo(g, state);
    return ti.styleHit || ti.tags ? `<span class="badge trend">${icon('trend')} On trend +${Math.round((ti.mult - 1) * 100)}%</span>` : '';
  }
  function flawBadges(g) {
    return (g.flaws || []).map(f => `<span class="badge flaw">${esc(R.flaw(f.id).name)}</span>`).join('');
  }
  function rarityBadge(g, known) {
    const r = R.rarity(g.rarity);
    return known ? `<span class="badge rar-${r.id}">${esc(r.name)}</span>` : '<span class="badge rar-unknown">Unknown label</span>';
  }

  /* --------------------------------------------------------------- header */
  function brandHTML() {
    return `${W.logo()}<div><div class="title">Thread Empire</div><div class="lvl">${esc(R.level(state).name)}</div></div>`;
  }
  function statsHTML() {
    const tr = R.trend(state);
    let pips = '';
    for (let i = 0; i < B.hoursPerDay; i++) pips += `<i class="pip${i < state.hours ? ' on' : ''}"></i>`;
    return `<div class="stat"><span class="k">Day</span><b>${state.day}</b></div>` +
      `<div class="stat${state.money < 0 ? ' neg' : ''}">${icon('coin')}<b>${money(state.money)}</b><span class="sr">money</span></div>` +
      `<div class="stat" title="Hours left today">${icon('clock')}<span class="pips" aria-hidden="true">${pips}</span><b>${state.hours}h</b><span class="sr">left today</span></div>` +
      `<div class="stat" title="Reputation">${icon('star')}<b>${Math.round(state.reputation)}</b><span class="k">rep</span></div>` +
      `<div class="stat trend-chip" title="${esc(tr.text)}">${icon('trend')}<span><span class="k">Trend</span> <b>${esc(tr.name)}</b> <span class="k">${plural(state.trendDaysLeft, 'day')} left</span></span></div>`;
  }
  function tabsHTML() {
    const tabs = [
      ['thrift', 'Thrift', state.thrift.length + ' on the rail'],
      ['studio', 'Design studio', plural(allPieces().length, 'piece')],
      ['shop', 'Shop', state.shopRail.length + '/' + R.railCapacity(state) + ' hung']
    ];
    return tabs.map((t, i) => `<button type="button" class="tab${ui.screen === t[0] ? ' on' : ''}" data-act="tab" data-screen="${t[0]}" data-key="tab-${t[0]}" ${ui.screen === t[0] ? 'aria-current="page"' : ''}>` +
      `<span class="tab-n" aria-hidden="true">${i + 1}</span><span class="tab-t">${t[1]}</span><small>${t[2]}</small></button>`).join('');
  }

  /* --------------------------------------------------------------- thrift */
  function thriftHTML() {
    const cards = state.thrift.map(thriftCard).join('');
    const tired = state.hours <= 0 ? '<p class="callout">You are out of hours. Head to the Shop and open up to end the day.</p>' : '';
    return `<section class="screen thrift" aria-labelledby="h-thrift">
      <div class="screen-head"><div><h1 id="h-thrift">Thrift market</h1>
      <p class="sub">Six pieces arrive every morning. Inspecting takes 1 hour and shows whether a piece is common, vintage or rare designer. Buying shows it too.</p></div>
      <div class="head-note">${icon('hanger')} You own ${plural(allPieces().length, 'piece')}</div></div>
      ${tired}
      <div class="thrift-layout">
        <div class="rail-wrap"><div class="rail-bar" aria-hidden="true"></div>
          ${cards ? `<ul class="thrift-rail">${cards}</ul>` : '<p class="empty-note">You bought the whole rail! Fresh stock arrives tomorrow.</p>'}
        </div>
        <aside class="panel remnants" aria-labelledby="h-rem">${remnantHTML()}</aside>
      </div></section>`;
  }
  function thriftCard(it, i) {
    const g = it.g, known = it.inspected;
    const est = R.value(g, state, { assumeCommon: !known });
    const fixed = Object.assign(clone(g), { flaws: [] });
    const fixedEst = R.value(fixed, state, { assumeCommon: !known });
    const haggleLabel = it.haggled ? 'Haggled' : 'Haggle';
    return `<li class="tcard">
      <div class="tcard-art">${W.garment(g, { mode: 'hanger' })}<span class="price-tag" aria-hidden="true">$${it.price}</span></div>
      <h3>${esc(g.name)}</h3>
      <div class="badges">${rarityBadge(g, known)}${flawBadges(g) || '<span class="badge ok">No flaws</span>'}${trendBadge(g)}</div>
      <p class="est">Worth about <b>$${est}</b>${known ? '' : ' if common'}${g.flaws.length ? `, <b>$${fixedEst}</b> repaired` : ''}</p>
      <div class="tcard-actions">
        <button type="button" class="btn small" data-act="inspect" data-i="${i}" data-key="inspect-${g.id}" ${known || state.hours < B.inspectHours ? 'disabled' : ''}>${icon('eye')}${known ? 'Inspected' : 'Inspect <span class="cost">1h</span>'}</button>
        <button type="button" class="btn small" data-act="haggle" data-i="${i}" data-key="haggle-${g.id}" ${it.haggled ? 'disabled' : ''}>${haggleLabel}</button>
        <button type="button" class="btn small primary" data-act="buy" data-i="${i}" data-key="buy-${g.id}" ${state.money < it.price ? 'disabled' : ''}>Buy $${it.price}</button>
      </div></li>`;
  }
  function remnantHTML() {
    const rows = D.options.fabric.map(f => {
      const lock = !R.isUnlocked(f, state);
      const have = state.cloth[f.id] || 0;
      return `<li class="rem"><span class="fab-sw tex-${esc(f.texture)}"></span><span class="rn"><b>${esc(f.name)}</b><small>${plural(have, 'unit')} owned</small></span>` +
        (lock ? `<span class="lock">${icon('lock')}${esc(R.unlockText(f))}</span>`
          : `<button type="button" class="btn small" data-act="cloth" data-fabric="${f.id}" data-key="cloth-${f.id}" ${state.money < f.clothPrice ? 'disabled' : ''}>Buy 1 · $${f.clothPrice}</button>`) + '</li>';
    }).join('');
    const needs = D.types.map(t => `${t.name.toLowerCase()} ${t.cloth}`).join(', ');
    return `<h2 id="h-rem">${icon('cloth')} Remnant bin</h2><p class="sub">Cloth for sewing originals in the studio. Units needed: ${esc(needs)}.</p><ul class="rem-list">${rows}</ul>`;
  }

  /* --------------------------------------------------------------- studio */
  function pickPiece(gid) {
    const f = R.find(state, gid);
    if (!f) return;
    ui.studio = { mode: 'edit', gid, draft: R.designOf(f.g), hist: [], paint: (ui.studio && ui.studio.paint) || 'red', name: '' };
  }
  function startSew() {
    const fab = D.options.fabric.find(f => R.isUnlocked(f, state) && (state.cloth[f.id] || 0) > 0) || D.options.fabric.find(f => R.isUnlocked(f, state)) || D.options.fabric[0];
    ui.studio = { mode: 'sew', draft: R.defaultDesign(D.types[0].id, fab.id, state), hist: [], paint: (ui.studio && ui.studio.paint) || 'red', name: '' };
  }
  function ensureStudio() {
    const st = ui.studio;
    if (st && (st.mode === 'sew' || R.find(state, st.gid))) return;
    const p = allPieces()[0];
    if (p) pickPiece(p.id); else startSew();
  }
  function pushHist() {
    const st = ui.studio;
    st.hist.push(JSON.stringify(st.draft));
    if (st.hist.length > 120) st.hist.shift();
  }
  function setDraft(prop, val) {
    const st = ui.studio;
    if (st.draft[prop] === val) return;
    pushHist();
    st.draft[prop] = val;
    if (prop === 'type') R.normalizeDesign(st.draft, state);
  }
  function previewOf(st) {
    if (st.mode === 'edit') {
      const g = R.find(state, st.gid).g;
      return Object.assign(clone(g), st.draft);
    }
    const p = Object.assign({ id: 'preview', flaws: [], rarity: D.rarities[0].id, origin: 'original', original: null }, clone(st.draft));
    p.name = st.name || R.autoName(p);
    return p;
  }

  function chip(prop, o, current, extra) {
    const locked = !R.isUnlocked(o, state);
    const on = current === o.id;
    const sw = prop === 'color' ? `<span class="sw-dot" style="--c:${o.hex}"></span>` : '';
    const lockTxt = locked ? `<span class="lock">${icon('lock')}${esc(R.unlockText(o))}</span>` : '';
    return `<button type="button" class="chip${on ? ' on' : ''}${prop === 'color' ? ' color' : ''}" data-act="set" data-prop="${prop}" data-val="${esc(o.id)}" data-key="set-${prop}-${esc(o.id)}" aria-pressed="${on}" ${locked && !on ? 'disabled' : ''} title="${locked ? 'Unlocks at the ' + esc(R.unlockText(o)) : esc(o.name)}">${sw}<span class="chip-t">${esc(o.name)}</span>${extra || ''}${lockTxt}</button>`;
  }
  function group(prop, list, current, extraFor) {
    return `<fieldset class="group"><legend>${PROP_LABEL[prop]}</legend><div class="chips${prop === 'color' ? ' colors' : ''}">` +
      list.map(o => chip(prop, o, current, extraFor ? extraFor(o) : '')).join('') + '</div></fieldset>';
  }
  function gridHTML(st) {
    const pal = D.options.color.filter(c => R.isUnlocked(c, state));
    const cells = st.draft.customPrint.map((c, i) => {
      const o = c ? R.opt('color', c) : null;
      return `<button type="button" class="cell" data-act="cell" data-i="${i}" data-key="cell-${i}" style="${o ? 'background:' + o.hex : ''}" aria-label="Row ${Math.floor(i / 8) + 1}, square ${i % 8 + 1}: ${o ? esc(o.name) : 'empty'}"></button>`;
    }).join('');
    const sw = pal.map(c => `<button type="button" class="sw${st.paint === c.id ? ' on' : ''}" data-act="paint" data-color="${c.id}" data-key="paint-${c.id}" style="--c:${c.hex}" aria-pressed="${st.paint === c.id}" title="${esc(c.name)}"><span class="sr">Paint with ${esc(c.name)}</span></button>`).join('');
    return `<div class="grid-editor"><p class="note">${icon('brush')} Paint one tile. It repeats across the whole garment. Click or drag; use Tab and Enter from the keyboard.</p>
      <div class="pgrid">${cells}</div>
      <div class="palette">${sw}<button type="button" class="sw eraser${st.paint === '' ? ' on' : ''}" data-act="paint" data-color="" data-key="paint-eraser" aria-pressed="${st.paint === ''}" title="Eraser">${icon('eraser')}<span class="sr">Eraser</span></button>
      <button type="button" class="btn small ghost" data-act="clear-grid" data-key="clear-grid">Clear tile</button></div></div>`;
  }

  function studioHTML() {
    ensureStudio();
    const st = ui.studio, editing = st.mode === 'edit';
    const f = editing ? R.find(state, st.gid) : null;
    const g = f ? f.g : null;
    const pv = previewOf(st);
    const d = st.draft;

    const pieces = allPieces();
    const pickList = pieces.map(p => `<li><button type="button" class="pick${editing && p.id === st.gid ? ' on' : ''}" data-act="pick" data-gid="${p.id}" data-key="pick-${p.id}" aria-pressed="${editing && p.id === st.gid}">
      <span class="thumb">${W.garment(p, { mode: 'hanger', cls: 'mini' })}</span>
      <span class="pick-text"><b>${esc(p.name)}</b><small>${esc(R.rarity(p.rarity).name)}${p.origin === 'original' ? ' · Original' : ''}${onRail(p) ? ' · On rail' : ''}${p.flaws.length ? ' · ' + plural(p.flaws.length, 'flaw') : ''}</small></span></button></li>`).join('');
    const clothList = D.options.fabric.filter(x => state.cloth[x.id]).map(x => `${esc(x.name)} ${state.cloth[x.id]}`).join(', ');

    // value and collector information
    const estNow = editing ? R.value(g, state) : 0;
    const estAfter = R.value(pv, state);
    let valueBox;
    if (editing) {
      const diff = estAfter - estNow;
      valueBox = `<div class="value-box"><span class="k">Estimated value</span><div class="vals"><b>$${estNow}</b>${diff ? ` <span class="arrow">to</span> <b class="${diff > 0 ? 'up' : 'down'}">$${estAfter}</b>` : ''}</div>${trendBadge(pv)}</div>`;
    } else {
      valueBox = `<div class="value-box"><span class="k">Estimated value</span><div class="vals"><b>$${estAfter}</b></div><small>Handmade originals get +${Math.round(B.originalBonus * 100)}%</small>${trendBadge(pv)}</div>`;
    }

    // controls
    let controls = '';
    if (!editing) controls += `<fieldset class="group"><legend>Garment</legend><div class="chips">` +
      D.types.map(t => `<button type="button" class="chip${d.type === t.id ? ' on' : ''}" data-act="set" data-prop="type" data-val="${t.id}" data-key="set-type-${t.id}" aria-pressed="${d.type === t.id}">${esc(t.name)}<span class="cost">${t.cloth} cloth</span></button>`).join('') + '</div></fieldset>';
    const costTag = (prop) => o => (editing && g[prop] !== o.id && o.cost ? `<span class="cost">$${o.cost}</span>` : '');
    controls += '<div class="ctl-section"><h3>Shape</h3>';
    R.SHAPE_PROPS.forEach(p => { if (R.applies(d.type, p)) controls += group(p, D.options[p], d[p], costTag(p)); });
    controls += '</div><div class="ctl-section"><h3>Material</h3>';
    if (editing) {
      controls += `<fieldset class="group"><legend>Fabric</legend><p class="note">${esc(optName('fabric', g.fabric))}. A piece's fabric can't be swapped. Take it apart to reuse the cloth.</p></fieldset>`;
    } else {
      const need = R.type(d.type).cloth;
      controls += group('fabric', D.options.fabric, d.fabric, o => { const have = state.cloth[o.id] || 0; return `<span class="cost${have >= need ? '' : ' short'}">${have}/${need}</span>`; });
    }
    controls += group('color', D.options.color, d.color, costTag('color'));
    controls += '</div><div class="ctl-section"><h3>Surface</h3>';
    controls += group('print', D.options.print, d.print, costTag('print'));
    if (d.print === 'custom') controls += gridHTML(st);
    controls += group('trim', D.options.trim, d.trim, costTag('trim'));
    controls += '</div>';

    // flaws and cost
    let flawBox = '', costBox = '', danger = '';
    if (editing) {
      flawBox = '<div class="ctl-section"><h3>Repairs</h3>' + (g.flaws.length ? '<ul class="flaw-list">' + g.flaws.map((fl, i) => {
        const fd = R.flaw(fl.id);
        return `<li><span>${esc(fd.name)} <small>costs ${Math.round((1 - fd.valueMult) * 100)}% of value</small></span><button type="button" class="btn small" data-act="repair" data-gid="${g.id}" data-i="${i}" data-key="repair-${g.id}-${i}" ${state.hours < B.repairHours || state.money < fd.repairCost ? 'disabled' : ''}>${icon('needle')}Repair $${fd.repairCost} · ${B.repairHours}h</button></li>`;
      }).join('') + '</ul>' : '<p class="note">No flaws. This piece is in good condition.</p>') + '</div>';

      const q = R.redesignQuote(g, d);
      const lines = q.items.map(it => `<li><span>${PROP_LABEL[it.prop]}: ${it.repaint ? 'repainted tile' : esc(optName(it.prop, it.from)) + ' to ' + esc(optName(it.prop, it.to))}</span><b>$${it.cost}</b></li>`).join('');
      let collector = '';
      const rar = R.rarity(g.rarity);
      if (rar.collectorMult > 1) {
        const iNow = Math.round(R.integrity(g) * 100), iAfter = Math.round(R.integrity(pv) * 100);
        collector = `<div class="collector${iAfter < iNow ? ' warn' : ''}"><b>${esc(rar.name)} piece.</b> Collector premium ${iNow}%${iAfter !== iNow ? ` to <b>${iAfter}%</b>` : ''} of full. ` +
          (iAfter < iNow ? 'Altering it cuts what collectors will pay.' : 'Repairs keep its premium. Redesigns reduce it.') +
          (R.changedProps(g) > 0 ? ` <button type="button" class="link" data-act="restore" data-key="restore">Restore original design</button>` : '') + '</div>';
      }
      costBox = `<div class="cost-box" aria-live="polite"><h3>Changes</h3>${lines ? `<ul class="cost-lines">${lines}</ul>` : '<p class="note">Pick options to see them on the form. Nothing is paid until you apply.</p>'}
        ${collector}
        <div class="cost-total"><span>Total</span><b>${q.items.length ? `$${q.money} · ${q.hours}h` : '$0'}</b></div>
        <div class="row-btns"><button type="button" class="btn small ghost" data-act="undo" data-key="undo" ${st.hist.length ? '' : 'disabled'}>${icon('undo')}Undo</button>
        <button type="button" class="btn small ghost" data-act="reset" data-key="reset" ${q.items.length ? '' : 'disabled'}>${icon('reset')}Reset</button>
        <button type="button" class="btn primary" data-act="apply" data-key="apply" ${q.items.length && state.hours >= q.hours && state.money >= q.money ? '' : 'disabled'}>${icon('scissors')}Apply redesign</button></div>
        ${q.items.length && state.hours < q.hours ? '<p class="note bad">No hours left today.</p>' : ''}${q.items.length && state.money < q.money ? '<p class="note bad">Not enough money.</p>' : ''}</div>`;
      danger = `<div class="danger-zone"><button type="button" class="btn small ghost" data-act="take-apart" data-key="take-apart" ${state.hours < B.takeApartHours ? 'disabled' : ''}>${icon('scissors')}Take apart for ${R.clothYield(g)} ${esc(optName('fabric', g.fabric).toLowerCase())} cloth · ${B.takeApartHours}h</button></div>`;
    } else {
      const q = R.sewQuote(d);
      const have = state.cloth[d.fabric] || 0;
      const enough = have >= q.cloth;
      costBox = `<div class="cost-box" aria-live="polite"><h3>Sew it</h3><ul class="cost-lines">
        <li><span>${esc(optName('fabric', d.fabric))} cloth</span><b class="${enough ? '' : 'short'}">${q.cloth} units (you have ${have})</b></li>
        <li><span>Thread, print and trim</span><b>$${q.money}</b></li><li><span>Time</span><b>${q.hours} hours</b></li></ul>
        ${enough ? '' : '<p class="note">Buy cloth at the Thrift remnant bin, or take a piece apart.</p>'}
        <div class="row-btns"><button type="button" class="btn small ghost" data-act="undo" data-key="undo" ${st.hist.length ? '' : 'disabled'}>${icon('undo')}Undo</button>
        <button type="button" class="btn small ghost" data-act="reset" data-key="reset">${icon('reset')}Reset</button>
        <button type="button" class="btn primary" data-act="sew" data-key="sew" ${enough && state.hours >= q.hours && state.money >= q.money ? '' : 'disabled'}>${icon('needle')}Sew original</button></div></div>`;
    }

    const nameVal = editing ? g.name : st.name;
    return `<section class="screen studio" aria-labelledby="h-studio">
      <div class="screen-head"><div><h1 id="h-studio">Design studio</h1><p class="sub">${editing ? 'Every change shows on the dress form. Nothing is paid until you apply. A redesign takes ' + plural(B.redesignHours, 'hour') + ', each repair ' + plural(B.repairHours, 'hour') + '.' : 'Sew an original from cloth. It takes ' + B.sewHours + ' hours.'}</p></div></div>
      <div class="studio-layout">
        <aside class="panel picker" aria-label="Your pieces">
          <button type="button" class="btn block${editing ? '' : ' primary'}" data-act="sew-mode" data-key="sew-mode">${icon('needle')}Sew a new original</button>
          <h2>Your pieces</h2>
          ${pieces.length ? `<ul class="pick-list">${pickList}</ul>` : '<p class="note">No pieces yet. Buy some at the Thrift market.</p>'}
          <p class="note">${icon('cloth')} Cloth: ${clothList || 'none'}</p>
        </aside>
        <div class="panel stage">
          <label class="name-field"><span>Name</span><input type="text" maxlength="40" data-field="name" data-key="name" value="${esc(nameVal)}" placeholder="${esc(R.autoName(pv))}"></label>
          <div class="badges">${editing ? rarityBadge(g, true) : '<span class="badge rar-common">Original</span>'}${editing && g.origin === 'original' ? '<span class="badge">Original</span>' : ''}${editing ? flawBadges(g) : ''}${editing && onRail(g) ? '<span class="badge">On your rail</span>' : ''}</div>
          <div class="form-wrap">${W.garment(pv, { mode: 'form', cls: 'big' })}</div>
          <div class="stage-info"><div class="style-box"><h3>Style points</h3>${styleBars(pv)}</div>${valueBox}</div>
        </div>
        <div class="panel controls">${controls}${flawBox}${costBox}${danger}</div>
      </div></section>`;
  }

  /* ----------------------------------------------------------------- shop */
  function shopHTML() {
    const lv = R.level(state), cap = R.railCapacity(state);
    let slots = '';
    for (let i = 0; i < cap; i++) {
      const g = state.shopRail[i];
      slots += g ? `<li class="slot"><div class="slot-art">${W.garment(g, { mode: 'hanger' })}</div><span class="slot-tag">$${g.price}</span></li>`
        : '<li class="slot empty" aria-hidden="true"><span class="empty-hanger"></span></li>';
    }
    const railList = state.shopRail.map(railItem).join('');
    const stockList = state.stock.map(g => `<li class="sitem"><span class="thumb">${W.garment(g, { mode: 'hanger', cls: 'mini' })}</span>
      <span class="si-main"><b>${esc(g.name)}</b><span class="badges">${flawBadges(g)}${trendBadge(g)}</span><small>Est. $${R.value(g, state)}${g.paid ? ' · paid $' + g.paid : ''}</small></span>
      <button type="button" class="btn small" data-act="hang" data-gid="${g.id}" data-key="hang-${g.id}" ${state.shopRail.length >= cap ? 'disabled' : ''}>${icon('hanger')}Hang</button></li>`).join('');
    return `<section class="screen shop" aria-labelledby="h-shop">
      <div class="screen-head"><div><h1 id="h-shop">Your ${esc(lv.name.toLowerCase())}</h1><p class="sub">${esc(lv.blurb)} Rent is $${lv.rent} a day.</p></div></div>
      <div class="storefront decor-${esc(lv.decor)}" style="--aw1:${lv.awning[0]};--aw2:${lv.awning[1]}">
        <div class="sf-awning" aria-hidden="true"></div>
        <div class="sf-sign">${esc(lv.name)}</div>
        <div class="sf-window"><div class="sf-rail" aria-hidden="true"></div><ul class="sf-slots" aria-label="Shop rail, ${state.shopRail.length} of ${cap} spaces used">${slots}</ul></div>
        <div class="sf-floor" aria-hidden="true"></div>
      </div>
      <div class="shop-layout">
        <div class="shop-main">
          <div class="panel"><h2>${icon('tag')} On the rail <small>${state.shopRail.length}/${cap}</small></h2>
            ${railList ? `<ul class="rail-list">${railList}</ul>` : '<p class="note">Nothing hung yet. Hang pieces from your workroom below.</p>'}</div>
          <div class="panel"><h2>${icon('hanger')} In the workroom <small>${state.stock.length}</small></h2>
            ${stockList ? `<ul class="stock-list">${stockList}</ul>` : '<p class="note">Your workroom is empty.</p>'}</div>
        </div>
        <aside class="shop-side">
          <div class="panel"><h2>Today's shoppers</h2><ul class="shoppers">${state.shoppers.map(shopperCard).join('')}</ul></div>
          <div class="panel open-panel"><button type="button" class="btn primary big block" data-act="open-shop" data-key="open-shop">${icon('door')}Open shop and end day ${state.day}</button>
            <p class="note">Shoppers each buy their best match. Then rent ($${lv.rent}) is paid.</p></div>
          ${levelCard()}
        </aside>
      </div></section>`;
  }
  function railItem(g) {
    const est = R.value(g, state);
    const ratio = g.price / Math.max(1, est);
    const lab = ratio > 1.2 ? 'high' : ratio < 0.85 ? 'bargain' : 'fair';
    const step = g.price >= 60 ? 5 : 1;
    return `<li class="ritem"><span class="thumb">${W.garment(g, { mode: 'hanger', cls: 'mini' })}</span>
      <div class="ri-main"><b>${esc(g.name)}</b><span class="badges">${rarityBadge(g, true)}${flawBadges(g)}${trendBadge(g)}</span>${styleBars(g, true)}</div>
      <div class="price-ctl"><div class="stepper">
        <button type="button" class="step" data-act="price-step" data-gid="${g.id}" data-d="${-step}" data-key="dec-${g.id}" aria-label="Lower price by $${step}">${icon('minus')}</button>
        <label class="price-in"><span aria-hidden="true">$</span><input type="number" min="1" max="9999" inputmode="numeric" value="${g.price}" data-field="price" data-gid="${g.id}" data-key="price-${g.id}" aria-label="Price for ${esc(g.name)}"></label>
        <button type="button" class="step" data-act="price-step" data-gid="${g.id}" data-d="${step}" data-key="inc-${g.id}" aria-label="Raise price by $${step}">${icon('plus')}</button></div>
        <small>Est. $${est} · <span class="pr pr-${lab}">${lab === 'high' ? 'High' : lab === 'bargain' ? 'Bargain' : 'Fair'}</span>${g.price !== est ? ` · <button type="button" class="link" data-act="price-est" data-gid="${g.id}" data-key="est-${g.id}">use $${est}</button>` : ''}</small></div>
      <button type="button" class="btn small ghost" data-act="unhang" data-gid="${g.id}" data-key="unhang-${g.id}">Take down</button></li>`;
  }
  function shopperCard(sh) {
    const a = R.customer(sh.archetype), wants = R.topWants(sh);
    const col = R.style(wants[0]).color;
    let best = null;
    state.shopRail.forEach(g => { const m = R.match(sh, g, state); if (!best || m > best.m) best = { g, m }; });
    const fit = best && best.m >= B.minMatchToBuy ? `Likes your <b>${esc(best.g.name)}</b> (${Math.round(best.m * 100)}% match)` : state.shopRail.length ? 'Nothing on your rail is their style yet' : 'Waiting for something on your rail';
    return `<li class="shopper"><span class="av">${W.person(sh.seed, col)}</span><div class="sh-main">
      <div><b>${esc(sh.name)}</b> <small>${esc(a.name)}</small></div>
      <div class="wants">${wants.map(w => `<span class="stchip" style="--c:${R.style(w).color}">${esc(R.style(w).name)}</span>`).join('')}${a.lovesRarity ? '<span class="stchip" style="--c:#7a5c2e">Collector</span>' : ''}</div>
      <small>Spends up to about $${Math.max(5, Math.round(sh.budget / 5) * 5)}</small><small class="fit">${fit}</small></div></li>`;
  }
  function levelCard() {
    const up = R.upgradeStatus(state);
    if (up.max) return `<div class="panel level-card"><h2>${icon('sparkle')} Fashion house</h2><p>You made it: your name is over the door. Keep growing your reputation and your best sale.</p><p class="note">Best sale so far: ${state.stats.bestSale ? '$' + state.stats.bestSale + ' for the ' + esc(state.stats.bestSaleName) : 'none yet'}.</p></div>`;
    const n = up.next;
    const unlocks = R.unlocksAt(state.level + 1);
    return `<div class="panel level-card"><h2>${icon('store')} Next: ${esc(n.name)}</h2><p class="note">${esc(n.blurb)}</p>
      <ul class="req"><li class="${up.needRep ? '' : 'met'}">Reputation ${Math.round(state.reputation)} of ${n.repNeeded}</li><li class="${up.needMoney ? '' : 'met'}">Money ${money(state.money)} of $${n.upgradeCost}</li></ul>
      <p class="note">${n.railSlots} rail spaces · ${n.shoppers}+ shoppers a day · rent $${n.rent} a day${unlocks.length ? '<br>Unlocks: ' + esc(unlocks.join(', ')) : ''}</p>
      <button type="button" class="btn block${up.can ? ' primary' : ''}" data-act="upgrade" data-key="upgrade" ${up.can ? '' : 'disabled'}>Move up for $${n.upgradeCost}</button></div>`;
  }

  /* --------------------------------------------------------------- modals */
  function reportHTML(r) {
    const lines = r.lines.map(l => {
      const col = R.style((l.shopper.wants || [])[0] || 'classic').color;
      return `<li class="rline${l.kind === 'sale' ? ' sold' : ''}"><span class="av">${W.person(l.shopper.seed, col)}</span><div>
        <div><b>${esc(l.shopper.name)}</b> <small>${esc(R.customer(l.shopper.archetype).name)}</small></div>
        <p class="quote">“${esc(l.quote)}”</p>${l.kind === 'sale' ? `<p class="outcome">Bought the <b>${esc(l.piece)}</b> for $${l.price}</p>` : ''}</div></li>`;
    }).join('');
    const repD = Math.round((r.repAfter - r.repBefore) * 10) / 10;
    const ev = r.events.map(e => `<li class="ev ev-${esc(e.kind)}">${esc(e.text)}</li>`).join('');
    return `<div class="modal report" role="dialog" aria-modal="true" aria-labelledby="m-title">
      <h2 id="m-title">Day ${r.day} report</h2><p class="sub">${esc(r.levelName)} · ${plural(r.sales.length, 'sale')} from ${plural(r.lines.length, 'shopper')}</p>
      <ul class="rlines">${lines}</ul>
      <table class="totals"><tbody>
        <tr><th scope="row">Sales</th><td class="up">+$${r.revenue}</td></tr>
        <tr><th scope="row">Spent today</th><td>-$${r.spent}</td></tr>
        <tr><th scope="row">Rent</th><td>-$${r.rent}</td></tr>
        <tr class="sum"><th scope="row">Profit</th><td class="${r.profit >= 0 ? 'up' : 'down'}">${r.profit >= 0 ? '+' : '-'}$${Math.abs(r.profit)}</td></tr>
        <tr><th scope="row">Reputation</th><td>${Math.round(r.repBefore)} to ${Math.round(r.repAfter)} <span class="${repD >= 0 ? 'up' : 'down'}">(${repD >= 0 ? '+' : ''}${repD})</span></td></tr>
        <tr><th scope="row">Money now</th><td>${money(r.moneyAfter)}</td></tr>
      </tbody></table>
      ${r.unsold ? `<p class="note">${plural(r.unsold, 'piece')} stayed on the rail. Try a lower price or a style today's shoppers want.</p>` : ''}
      ${ev ? `<ul class="events">${ev}</ul>` : ''}
      <div class="row-btns end"><button type="button" class="btn primary big" data-act="next-day" data-key="next-day">Start day ${r.day + 1}</button></div></div>`;
  }
  function modalHTML() {
    if (ui.modal && ui.modal.kind === 'confirm') {
      const m = ui.modal;
      return `<div class="backdrop" data-act="modal-close"></div><div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-title"><h2 id="m-title">${esc(m.title)}</h2><p>${esc(m.text)}</p>
        <div class="row-btns end"><button type="button" class="btn ghost" data-act="modal-close" data-key="m-no">Cancel</button><button type="button" class="btn primary" data-act="confirm-yes" data-key="m-yes">${esc(m.yes)}</button></div></div>`;
    }
    if (state.lastReport && !state.reportSeen) return `<div class="backdrop"></div>${reportHTML(state.lastReport)}`;
    return '';
  }
  function tutorialHTML() {
    if (!ui.tutorialOpen || (state.lastReport && !state.reportSeen)) return '';
    const steps = D.tutorial, i = Math.min(state.tutorial.step, steps.length - 1), s = steps[i];
    const last = i === steps.length - 1;
    return `<aside class="tutorial" aria-labelledby="tut-title"><div class="tut-step">Tutorial · ${i + 1} of ${steps.length}</div><h2 id="tut-title">${esc(s.title)}</h2><p>${esc(s.text)}</p>
      <div class="row-btns"><button type="button" class="btn small ghost" data-act="tut-skip" data-key="tut-skip">${last ? 'Close' : 'Skip'}</button>
      ${i > 0 ? '<button type="button" class="btn small" data-act="tut-back" data-key="tut-back">Back</button>' : ''}
      <button type="button" class="btn small primary" data-act="tut-next" data-key="tut-next">${last ? 'Start playing' : 'Next'}</button></div></aside>`;
  }

  /* --------------------------------------------------------------- render */
  function render() {
    const active = document.activeElement;
    const key = active && active.dataset ? active.dataset.key : null;
    const sel = active && active.tagName === 'INPUT' && active.type === 'text' ? [active.selectionStart, active.selectionEnd] : null;
    $('#brand').innerHTML = brandHTML();
    $('#stats').innerHTML = statsHTML();
    $('#tabs').innerHTML = tabsHTML();
    $('#screen').innerHTML = ui.screen === 'studio' ? studioHTML() : ui.screen === 'shop' ? shopHTML() : thriftHTML();
    $('#modal-root').innerHTML = modalHTML();
    $('#tutorial').innerHTML = tutorialHTML();
    document.body.classList.toggle('has-modal', !!$('#modal-root').firstChild);
    const modal = $('#modal-root .modal');
    if (modal) {
      const inside = key && modal.querySelector(`[data-key="${key}"]`);
      (inside || modal.querySelector('.btn.primary') || modal.querySelector('button')).focus({ preventScroll: true });
      return;
    }
    if (key) {
      const el = document.querySelector(`[data-key="${key}"]`);
      if (el && !el.disabled) {
        el.focus({ preventScroll: true });
        if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* not a text field */ }
      }
    }
  }
  function goScreen(name) {
    ui.screen = name;
    render();
    window.scrollTo({ top: 0 });
  }

  /* -------------------------------------------------------------- actions */
  const ACTIONS = {
    tab: ds => goScreen(ds.screen),
    inspect: ds => act(R.inspect(state, +ds.i)),
    haggle: ds => act(R.haggle(state, +ds.i)),
    buy: ds => {
      const it = state.thrift[+ds.i];
      const res = R.buy(state, +ds.i);
      if (res.ok && it && (!ui.studio || ui.studio.mode === 'sew' || !R.find(state, ui.studio.gid))) pickPiece(it.g.id);
      act(res);
    },
    cloth: ds => act(R.buyCloth(state, ds.fabric)),

    pick: ds => { pickPiece(ds.gid); render(); },
    'sew-mode': () => { startSew(); render(); },
    set: ds => { setDraft(ds.prop, ds.val); render(); },
    paint: ds => { ui.studio.paint = ds.color; render(); },
    cell: (ds, el, e) => {
      if (e.detail !== 0) return;      // mouse and touch painting happens on pointerdown
      pushHist();
      const cur = ui.studio.draft.customPrint[+ds.i];
      ui.studio.draft.customPrint[+ds.i] = cur === ui.studio.paint ? '' : ui.studio.paint;
      render();
    },
    'clear-grid': () => { pushHist(); ui.studio.draft.customPrint = R.blankGrid(); render(); },
    undo: () => { const st = ui.studio; if (st.hist.length) st.draft = JSON.parse(st.hist.pop()); render(); },
    reset: () => {
      const st = ui.studio;
      pushHist();
      if (st.mode === 'edit') st.draft = R.designOf(R.find(state, st.gid).g);
      else st.draft = R.defaultDesign(st.draft.type, st.draft.fabric, state);
      render();
    },
    restore: () => {
      const st = ui.studio, g = R.find(state, st.gid).g;
      pushHist();
      st.draft = Object.assign(R.designOf(g), clone(g.original), { type: g.type, fabric: g.fabric });
      render();
    },
    apply: () => {
      const st = ui.studio;
      const res = R.applyRedesign(state, st.gid, st.draft);
      if (res.ok) { st.hist = []; st.draft = R.designOf(R.find(state, st.gid).g); }
      act(res);
    },
    sew: () => {
      const st = ui.studio;
      const res = R.sewNew(state, st.draft, st.name);
      if (res.ok) pickPiece(res.gid);
      act(res);
    },
    repair: ds => act(R.repair(state, ds.gid, +ds.i)),
    'take-apart': () => {
      const g = R.find(state, ui.studio.gid).g;
      confirmBox('Take apart the ' + g.name + '?', 'You will get ' + plural(R.clothYield(g), 'unit') + ' of ' + optName('fabric', g.fabric).toLowerCase() +
        ' cloth for sewing originals. The piece will be gone for good. Takes ' + plural(B.takeApartHours, 'hour') + '.', 'Take it apart', () => {
        const res = R.takeApart(state, g.id);
        ui.studio = null;
        act(res);
      });
    },

    hang: ds => act(R.hang(state, ds.gid)),
    unhang: ds => act(R.unhang(state, ds.gid)),
    'price-step': ds => { const f = R.find(state, ds.gid); if (f) act(R.setPrice(state, ds.gid, f.g.price + Number(ds.d))); },
    'price-est': ds => { const f = R.find(state, ds.gid); if (f) act(R.setPrice(state, ds.gid, R.value(f.g, state))); },
    upgrade: () => act(R.upgrade(state)),
    'open-shop': () => {
      const go = () => { ui.modal = null; R.openShop(state); commit(); };
      if (!state.shopRail.length) confirmBox('Open with an empty rail?', 'Nobody can buy anything today, and shoppers who find an empty rail cost you reputation.', 'Open anyway', go);
      else if (state.hours >= 3 && state.thrift.length && state.money >= Math.min.apply(null, state.thrift.map(t => t.price)))
        confirmBox('End day ' + state.day + '?', 'You still have ' + plural(state.hours, 'hour') + ' left. Opening the shop ends the day.', 'Open shop', go);
      else go();
    },
    'next-day': () => {
      state.reportSeen = true;
      ui.screen = 'thrift';
      commit();
      $('#screen').focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    },

    help: () => { ui.tutorialOpen = true; state.tutorial.step = 0; render(); const b = $('[data-key="tut-next"]'); if (b) b.focus(); },
    'tut-next': () => {
      const n = D.tutorial.length;
      if (state.tutorial.step >= n - 1) { ui.tutorialOpen = false; state.tutorial.done = true; commit(); return; }
      state.tutorial.step++;
      ui.screen = D.tutorial[state.tutorial.step].screen || ui.screen;
      commit();
    },
    'tut-back': () => { state.tutorial.step = Math.max(0, state.tutorial.step - 1); ui.screen = D.tutorial[state.tutorial.step].screen || ui.screen; commit(); },
    'tut-skip': () => { ui.tutorialOpen = false; state.tutorial.done = true; commit(); },

    'new-game': () => confirmBox('Start a new game?', 'Your current shop, money and pieces will be lost. This cannot be undone.', 'Start over', () => {
      S.clear();
      state = S.create();
      ui.studio = null;
      ui.screen = 'thrift';
      ui.tutorialOpen = true;
      commit();
      toast('A fresh start: $' + B.startMoney + ', a sewing machine and a market stall.');
    }),
    'modal-close': () => { if (ui.modal) { ui.modal = null; render(); } },
    'confirm-yes': () => { const m = ui.modal; ui.modal = null; if (m && m.onYes) m.onYes(); else render(); }
  };

  /* ---------------------------------------------------------------- input */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = ACTIONS[el.dataset.act];
    if (!fn) return;
    e.preventDefault();
    fn(el.dataset, el, e);
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.field === 'name') {
      const st = ui.studio;
      if (st.mode === 'edit') act(R.rename(state, st.gid, el.value));
      else { st.name = el.value.trim().slice(0, 40); render(); }
    } else if (el.dataset.field === 'price') {
      act(R.setPrice(state, el.dataset.gid, el.value));
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.field) { e.target.blur(); return; }
    const modal = $('#modal-root .modal');
    if (modal) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (ui.modal) ACTIONS['modal-close']();
        else ACTIONS['next-day']();
      } else if (e.key === 'Tab') {
        const items = Array.prototype.slice.call(modal.querySelectorAll('button:not([disabled])'));
        if (!items.length) return;
        const i = items.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
        else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
        else if (i === -1) { e.preventDefault(); items[0].focus(); }
      }
      return;
    }
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '1') goScreen('thrift');
    else if (e.key === '2') goScreen('studio');
    else if (e.key === '3') goScreen('shop');
    else if (e.key === 'Escape' && ui.tutorialOpen) ACTIONS['tut-skip']();
  });

  // Drag-painting the custom print tile
  function paintCell(i) {
    const st = ui.studio;
    if (!st || st.draft.customPrint[i] === st.paint) return;
    st.draft.customPrint[i] = st.paint;
    render();
  }
  document.addEventListener('pointerdown', e => {
    const c = e.target.closest('[data-act="cell"]');
    if (!c) return;
    e.preventDefault();
    if (c.hasPointerCapture && c.hasPointerCapture(e.pointerId)) c.releasePointerCapture(e.pointerId);
    ui.dragPaint = true;
    pushHist();
    const i = +c.dataset.i, st = ui.studio;
    if (st.draft.customPrint[i] === st.paint && st.paint) { st.draft.customPrint[i] = ''; render(); }
    else paintCell(i);
  });
  document.addEventListener('pointerover', e => {
    if (!ui.dragPaint) return;
    const c = e.target.closest('[data-act="cell"]');
    if (c) paintCell(+c.dataset.i);
  });
  document.addEventListener('pointerup', () => { ui.dragPaint = false; });
  document.addEventListener('pointercancel', () => { ui.dragPaint = false; });

  if (ui.tutorialOpen) ui.screen = D.tutorial[Math.min(state.tutorial.step, D.tutorial.length - 1)].screen || 'thrift';
  render();
  S.save(state);

  // A small handle for testing from the browser console
  window.TE_Game = { get state() { return state; }, ui, render, ACTIONS };
})();
