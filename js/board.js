// Plateau de jeu, tactile et souris : toucher/clic OU glisser-déposer. Fonctionne pour une partie locale ou en ligne :
// il ne parle qu'à une "session" (voir session-local.js et online.js) et affiche ce que session.view() renvoie.
(function () {
  const G = window.PPGame;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const imgOf = (id) => { const d = G.def({ id }); return (d && d.image) || `assets/cards/${id}.png`; };
  const nameOf = (id) => (G.def({ id }) || {}).name || id;

  function mount(root, session, opts) {
    opts = opts || {};
    const ui = { selected: null, discardMode: false, log: false, rules: false, info: null };
    let busy = false, toastTimer = null, drag = null;
    const ac = new AbortController(); const sig = { signal: ac.signal };   // tous les écouteurs partent avec la partie (sinon ils s'empilent à chaque partie)
    const snd = (n) => { try { window.PPAudio && window.PPAudio.sfx(n); } catch (e) { /* le son ne doit jamais gêner le jeu */ } };
    let freshSlots = new Set();

    const view = () => session.view();
    const rewardLine = (v) => !v.reward ? '' : v.reward.timeout ? '<p class="note">Temps écoulé : pas de nuggets pour cette partie.</p>' : v.reward.resigned ? '<p class="note">Tu as abandonné : pas de nuggets pour cette partie.</p>' : `<p><b>+${v.reward.gain} 🍗</b> ajoutés à ta réserve${v.reward.overflow > 0 ? `<br><span class="note">+${v.reward.overflow} 🍗 de plus comptent pour ton score et le classement (plafond de la réserve du jour atteint).</span>` : ''}</p>${v.reward.plume ? `<p><b>+${v.reward.plume} 🪶</b> plume d'or pour ta victoire !</p>` : v.reward.plume_capped ? '<p class="note">Plafond de plumes d\'or du jour atteint.</p>' : ''}`;
    // Chrono (parties chronométrées) : temps restant du joueur i, d'après l'heure du serveur.
    const fmt = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
    const skewOf = (v) => { if (v.clock && v.clock.now !== ui.clkNow) { ui.clkNow = v.clock.now; ui.skew = Date.parse(v.clock.now) - Date.now(); ui.claimed = false; } return ui.skew || 0; };
    const leftOf = (v, i) => { const c = v.clock; let l = c.left[i]; if (v.winner === null && c.turn === i) l -= Date.now() + skewOf(v) - Date.parse(c.since); return l; };
    const clockTimer = setInterval(() => {
      const v = view(); if (!v || !v.clock || v.winner !== null) return;
      [0, 1].forEach((i) => { const el = root.querySelector(`[data-clk="${i}"]`); if (el) { const l = leftOf(v, i); el.textContent = fmt(l); el.classList.toggle('low', l <= 30000); } });
      if (leftOf(v, v.clock.turn) <= 0 && !ui.claimed && session.claimTimeout) { ui.claimed = true; session.claimTimeout().then((r) => { if (!r || !r.view) setTimeout(() => { ui.claimed = false; }, 2500); }).catch(() => { ui.claimed = false; }); }
    }, 500);
    const canAct = (v) => !v.passing && v.winner === null && v.turn === v.me && !busy;

    const sigOf = (sl) => [sl.egg, sl.chick, sl.hen].map((c) => (c ? c.uid || c.id : '')).join('|');
    function slotHtml(v, pi, i, mine, targets) {
      const sl = v.players[pi].slots[i];
      const layers = [sl.egg, sl.chick, sl.hen].filter(Boolean);
      const gold = G.isChainGold(sl) || G.isHenGold(sl);
      const isTarget = mine && targets.slots.includes(i);
      const fresh = pi !== v.me && freshSlots.has(i) ? ' fresh' : '';
      const stack = layers.map((c, k) => `<div class="layer${k === layers.length - 1 ? fresh : ''}" data-id="${c.id}" style="left:calc(var(--cw)*${(k * 0.17).toFixed(2)});top:calc(var(--cw)*${(k * 0.14).toFixed(2)});z-index:${k}"><img src="${imgOf(c.id)}" alt="" draggable="false"></div>`).join('');
      const canCol = mine && canAct(v) && G.canCollect(v, pi, i);
      return `<div class="slotbox"><div class="slot ${isTarget ? 'target' : ''} ${gold ? 'gold' : ''}" data-slot="${i}" data-owner="${pi}">${stack}
        ${canCol ? `<button class="collect" data-collect="${i}">Cuire<br>${G.collectLabel(v, pi, i)}</button>` : ''}</div>
        <div class="chain">${esc(layers.map((c) => nameOf(c.id)).join(' › ')) || '&nbsp;'}</div></div>`;
    }
    function factoryHtml(v, pi, mine, targets) {
      const f = v.players[pi].factory;
      const isTarget = mine && ui.selectedKind === 'factory' && targets.direct;
      return `<div class="slotbox"><div class="slot factory ${isTarget ? 'target' : ''}" data-factory="1" data-owner="${pi}">
        ${f ? `<div class="layer" data-id="${f.id}" style="left:calc(var(--cw)*.1);top:calc(var(--cw)*.1)"><img src="${imgOf(f.id)}" alt="" draggable="false"></div>` : '<span class="hint">usine</span>'}</div>
        <div class="chain">${f ? esc(nameOf(f.id)) : '&nbsp;'}</div></div>`;
    }
    function boardHtml(v, pi, mine, label) {
      const targets = mine && ui.selected ? G.targets(v, pi, ui.selected) : { slots: [], direct: false };
      const slots = v.players[pi].slots.map((_, i) => slotHtml(v, pi, i, mine, targets)).join('');
      return `<section class="board ${mine ? 'mine' : 'theirs'}"><span class="who">${label}</span>${factoryHtml(v, pi, mine, targets)}${slots}</section>`;
    }

    function render() {
      const v = view(); if (v.rules) G.setRules(v.rules);
      const me = v.me, op = 1 - me;
      // ce que l'adversaire vient de poser (mis en évidence) + sons / vibration aux changements de tour et à la fin
      const opSigs = v.players[op].slots.map(sigOf); freshSlots = new Set();
      if (ui.prevOp && ui.prevOp.length === opSigs.length) opSigs.forEach((s, i) => { if (s !== ui.prevOp[i] && s.replace(/\|/g, '')) freshSlots.add(i); });
      ui.prevOp = opSigs;
      if (freshSlots.size && !session.local) snd('oppPlay');
      if (!session.local && v.winner === null && !v.passing && ui.lastTurn !== undefined && ui.lastTurn !== v.me && v.turn === v.me) { snd('turn'); try { navigator.vibrate && navigator.vibrate(60); } catch (e) { /* rien */ } }
      ui.lastTurn = v.turn;
      if (v.winner !== null && !ui.ended) { ui.ended = true; snd(session.local || v.winner === v.me ? 'win' : 'lose'); } const names = session.names ? session.names() : ['Joueur 1', 'Joueur 2'];
      const mineTurn = canAct(v);
      const hand = v.players[me].hand;
      const sel = ui.selected ? hand.find((c) => c.uid === ui.selected) : null;
      if (ui.selected && !sel) ui.selected = null;
      ui.selectedKind = sel ? G.def(sel).kind : null;
      const direct = sel && ['factory', 'instant', 'ble'].includes(ui.selectedKind);
      const handHtml = v.passing
        ? Array.from({ length: hand.length || v.players[me].handCount }, () => '<div class="card back"><img src="assets/cards/dos.png" alt="" draggable="false"></div>').join('')
        : hand.map((c) => `<div class="card ${c.uid === ui.selected ? 'selected' : ''}" data-uid="${c.uid}" data-id="${c.id}"><img src="${imgOf(c.id)}" alt="${esc(nameOf(c.id))}" draggable="false"></div>`).join('');
      let status;
      if (v.winner !== null) status = `${esc(names[v.winner])} a gagné !`;
      else if (v.passing) status = '';
      else if (ui.inspect) status = '💡 Touche la carte dont tu veux lire l\'effet';
      else if (v.turn !== me) status = `Tour de ${esc(names[v.turn])}…`;
      else if (ui.discardMode) status = 'Touche la carte à défausser';
      else if (sel && direct) status = `Appuie sur « Jouer » (ou glisse ${esc(nameOf(sel.id))} sur ton plateau)`;
      else if (sel) status = `Glisse ${esc(nameOf(sel.id))} sur un emplacement vert, ou touche-le`;
      else if (v.actionUsed) status = v.extraHen > 0 ? 'Blé : pose une Poule en plus, ou termine ton tour' : (v.objectUsed ? 'Action faite. Termine ton tour' : 'Action faite. Un objet à jouer ? Sinon termine ton tour');
      else status = v.objectUsed ? 'À toi : joue une carte, cuis une Poule ou défausse' : 'À toi : joue une carte, cuis une Poule ou défausse (et un objet en plus si tu veux)';
      const infoId = ui.info || (sel && sel.id);
      const info = infoId ? `<b>${esc(nameOf(infoId))}</b> · ${esc((G.def({ id: infoId }) || {}).text || '')}` : '';
      const pill = (pi) => `<span class="pill ${v.turn === pi ? 'active' : ''}">${esc(names[pi])} <b>${v.players[pi].nuggets}</b>/${v.rules ? v.rules.CONFIG.WIN : 20} 🍗${v.clock ? ` <span class="clk" data-clk="${pi}">${fmt(leftOf(v, pi))}</span>` : ''}</span>`;
      const canPlayDirect = mineTurn && direct && G.targets(v, me, ui.selected).direct;
      root.innerHTML = `<div class="game ${ui.discardMode ? 'discard-mode' : ''} ${ui.inspect ? 'inspect' : ''}">
        <header class="bar">${opts.onBack ? '<button data-act="back" class="ghost">‹ Menu</button>' : ''}<div class="score">${pill(0)}${pill(1)}</div>
          <div class="bar-btns"><button data-act="bulb" class="bulb-main ${ui.inspect ? 'on' : ''}" aria-label="Lire l'effet d'une carte">💡</button><button data-act="log" class="ghost">Journal</button><button data-act="rules" class="ghost">?</button>${window.PPAudio ? `<button data-act="sound" class="ghost" aria-label="Musique">${window.PPAudio.prefs().music ? '🔊' : '🔇'}</button>` : ''}</div></header>
        ${boardHtml(v, op, false, `${esc(names[op])} · main ${v.players[op].handCount}`)}
        <div class="middle"><div class="status">${status}</div><div class="info">${info}</div>
          <div class="actions"><span class="pile">Pioche ${v.deckCount}</span><span class="pile pile-discard">Défausse ${v.discardCount}</span>
            <button data-act="play" ${canPlayDirect ? '' : 'disabled'}>Jouer</button>
            <button data-act="discard" class="${ui.discardMode ? 'on' : ''}" ${mineTurn && !v.actionUsed ? '' : 'disabled'}>${ui.discardMode ? 'Annuler' : 'Défausser'}</button>
            <button data-act="end" ${mineTurn && (v.actionUsed || hand.length === 0) ? '' : 'disabled'}>Fin du tour</button></div></div>
        ${boardHtml(v, me, mineTurn, `${esc(names[me])}${v.passing ? '' : ' (toi)'}`)}
        <div class="hand">${handHtml}</div>
        <div id="overlay" class="overlay" ${overlayHtml(v, names) ? '' : 'hidden'}>${overlayHtml(v, names)}</div>
      </div>`;
    }

    const KIND = { egg: 'Oeuf', chick: 'Poussin', infiltre: 'Poussin déguisé en Poule', hen: 'Poule', factory: 'Usine', instant: 'Objet : nuggets', ble: 'Objet : bonus' };
    function cardModal(id) {
      const d = G.def({ id }) || {}; const cfg = (view().rules && view().rules.CONFIG) || {}; const serie = d.series || (d.gold ? 'or' : null);
      return `<div class="modal cardinfo"><img src="${imgOf(id)}" alt="${esc(d.name || id)}"><h2>${esc(d.name || id)}</h2><p class="note">${esc(KIND[d.kind] || '')}${serie ? ' · série ' + esc(((cfg.SERIES || {})[serie] || {}).name || serie) : ''}</p><p>${esc(d.text || 'Pas de description.')}</p><button class="big" data-act="closeoverlay">Fermer</button></div>`;
    }

    function overlayHtml(v, names) {
      const W = v.rules ? v.rules.CONFIG : { WIN: 20, HAND: 5, GOLD_MULT: 3 };
      if (v.winner !== null) return `<div class="modal"><h2>🏆 ${esc(names[v.winner])} gagne !</h2><p>${v.players[v.winner].nuggets} nuggets en ${v.turnCount} tours.</p>${rewardLine(v)}${session.restart ? '<button class="big" data-act="restart">Rejouer</button>' : ''}<button class="big" data-act="back">Menu</button></div>`;
      if (v.reveal) return `<div class="modal"><h2>🕵️ Main de ${esc(names[1 - v.me])}</h2>${session.local ? `<p>${esc(names[v.me])} seul regarde l'écran !</p>` : ''}<div class="row">${v.reveal.cards.map((id) => `<img src="${imgOf(id)}" alt="${esc(nameOf(id))}">`).join('') || '<em>Main vide</em>'}</div><button class="big" data-act="ack">J'ai vu</button></div>`;
      if (v.passing) return `<div class="modal"><h2>${esc(names[v.me])}, à toi !</h2><p>${esc(v.passMsg || '')}</p><p>Passe l'écran, puis touche le bouton.</p><button class="big" data-act="go">Je suis ${esc(names[v.me])}</button></div>`;
      if (ui.card) return cardModal(ui.card);
      if (ui.log) return `<div class="modal"><h2>Journal</h2><div class="logtext">${v.log.slice().reverse().map((l) => `<div>${esc(l)}</div>`).join('')}</div><button class="big" data-act="closeoverlay">Fermer</button></div>`;
      if (ui.rules) return `<div class="modal"><h2>Règles</h2><ul>
        <li>Premier à <b>${W.WIN} nuggets</b>.</li>
        <li>Chaque tour : <b>une action</b> (jouer une carte, cuire une Poule, ou défausser une carte pour en piocher une). Main complétée à ${W.HAND} en fin de tour.</li>
        <li>Un emplacement monte : Oeuf › Poussin › Poule. Il faut une <b>usine</b> pour cuire une Poule.</li>
        <li><b>Séries</b> (comme l'Or) : si l'Oeuf, le Poussin et la Poule sont de la même série, la Poule rapporte plus (×${(W.SERIES && W.SERIES.or && W.SERIES.or.mult) || W.GOLD_MULT} pour l'Or). Une carte de série posée sur une carte classique brise la suite : elle compte comme une carte classique.</li>
        <li><b>Objets</b> (Blé, Nugget…) : un seul par tour, en plus de ton action.</li>
        <li><b>Pouss'infiltré</b> : se pose sur un Oeuf, compte comme une Poule. <b>Poul'épique</b> : Poule en Or si l'Oeuf dessous est en Or.</li>
        <li><b>Blé</b> : une pose de Poule en plus ce tour (il faut une Poule en main et un Poussin libre).</li></ul><button class="big" data-act="closeoverlay">Fermer</button></div>`;
      return '';
    }

    function toast(msg) {
      let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
      t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
    }
    async function act(fn, sound) {
      if (busy) return; busy = true; render();
      try { const r = await fn(); if (r && r.ok === false) { snd('error'); toast(r.error || 'Action impossible'); } else { if (sound) snd(sound); ui.selected = null; ui.discardMode = false; ui.info = null; } }
      catch (e) { snd('error'); toast(e.message || 'Erreur'); }
      busy = false; render();
    }

    // ---------- clics et boutons ----------
    root.addEventListener('click', (e) => {
      const v = view();
      const btn = e.target.closest('[data-act]');
      if (btn) {
        const a = btn.dataset.act;
        if (a === 'back') opts.onBack && opts.onBack();
        else if (a === 'restart') session.restart && (session.restart(), ui.selected = null, render());
        else if (a === 'go') { session.go(); render(); }
        else if (a === 'ack') act(() => session.ack());
        else if (a === 'bulb') { ui.inspect = !ui.inspect; ui.selected = null; ui.discardMode = false; render(); }
        else if (a === 'log') { ui.log = true; render(); }
        else if (a === 'rules') { ui.rules = true; render(); }
        else if (a === 'sound') { window.PPAudio.toggleMusic(); render(); }
        else if (a === 'closeoverlay') { ui.log = ui.rules = false; ui.card = null; render(); }
        else if (a === 'discard') { ui.discardMode = !ui.discardMode; ui.selected = null; render(); }
        else if (a === 'end') act(() => session.end(), 'click');
        else if (a === 'play' && ui.selected) act(() => session.play(ui.selected, 0), 'play');
        return;
      }
      if (ui.inspect) { const t = e.target.closest('[data-id]'); if (t && !t.classList.contains('back')) { ui.card = t.dataset.id; ui.inspect = false; render(); } return; }
      const lay = e.target.closest('.layer[data-id]');
      if (lay && !ui.selected) { ui.card = lay.dataset.id; render(); return; }
      if (!canAct(v)) return;
      const col = e.target.closest('[data-collect]');
      if (col) { act(() => session.collect(+col.dataset.collect), 'cook'); return; }
      const handCard = e.target.closest('.hand .card:not(.back)');
      if (handCard && ui.discardMode) { act(() => session.discard(+handCard.dataset.uid), 'discard'); return; }
      const slot = e.target.closest('.slot[data-slot]');
      if (slot && +slot.dataset.owner === v.me && ui.selected) { act(() => session.play(ui.selected, +slot.dataset.slot), 'play'); return; }
      const fac = e.target.closest('.slot.factory');
      if (fac && +fac.dataset.owner === v.me && ui.selected) { act(() => session.play(ui.selected, 0), 'play'); return; }
      const layer = e.target.closest('.layer');
      if (layer && !ui.selected) { ui.info = layer.dataset.id; render(); }
    }, sig);
    root.addEventListener('mouseover', (e) => {
      const el = e.target.closest('[data-id]'); const box = $('.info', root);
      if (el && box && !drag) { const d = G.def({ id: el.dataset.id }); if (d) box.innerHTML = `<b>${esc(d.name)}</b> · ${esc(d.text)}`; }
    }, sig);

    // ---------- glisser-déposer (souris et doigt) ----------
    root.addEventListener('pointerdown', (e) => {
      const v = view(); const card = e.target.closest('.hand .card:not(.back)');
      if (ui.inspect) return;
      if (!card || !canAct(v) || ui.discardMode || e.button > 0) return;
      const uid = +card.dataset.uid, sx = e.clientX, sy = e.clientY; let started = false, ghost = null;
      const targets = G.targets(v, v.me, uid); const kind = G.def({ id: card.dataset.id }).kind;
      const dropSlots = [...root.querySelectorAll('.board.mine .slot[data-slot]')];
      const move = (ev) => {
        if (!started && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
          started = true; drag = true; ui.selected = uid;
          ghost = document.createElement('div'); ghost.className = 'ghost-card'; ghost.innerHTML = card.innerHTML; document.body.appendChild(ghost);
          card.classList.add('dragging');
          dropSlots.forEach((s) => { if (targets.slots.includes(+s.dataset.slot)) s.classList.add('target'); });
          if (kind === 'factory' && targets.direct) $('.board.mine .slot.factory', root).classList.add('target');
          if (['instant', 'ble'].includes(kind) && targets.direct) $('.board.mine', root).classList.add('drop-ok');
          $('.pile-discard', root).classList.add('drop-ok');
        }
        if (started) {
          ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
          root.querySelectorAll('.hover').forEach((x) => x.classList.remove('hover'));
          const under = document.elementFromPoint(ev.clientX, ev.clientY); const z = under && under.closest('.slot, .pile-discard, .board.mine');
          if (z) z.classList.add('hover');
        }
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointercancel', up);
        if (!started) { ui.selected = ui.selected === uid ? null : uid; ui.info = null; render(); return; }
        ghost.remove(); drag = null;
        const under = document.elementFromPoint(ev.clientX, ev.clientY); const z = under || document.body;
        const slot = z.closest('.slot[data-slot]'); const fac = z.closest('.slot.factory'); const disc = z.closest('.pile-discard'); const mineBoard = z.closest('.board.mine');
        if (disc) act(() => session.discard(uid), 'discard');
        else if (slot && +slot.dataset.owner === v.me) act(() => session.play(uid, +slot.dataset.slot), 'play');
        else if (fac && +fac.dataset.owner === v.me) act(() => session.play(uid, 0), 'play');
        else if (mineBoard && ['instant', 'ble', 'factory'].includes(kind)) act(() => session.play(uid, 0), 'play');
        else { ui.selected = uid; render(); }
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up, { once: true }); window.addEventListener('pointercancel', up, { once: true });
    }, sig);

    session.onChange = render;
    render();
    return { render, destroy() { ac.abort(); clearInterval(clockTimer); clearTimeout(toastTimer); root.innerHTML = ''; session.onChange = null; } };
  }
  window.PPBoard = { mount, imgOf };
})();
