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
    const ui = { selected: null, discardMode: false, log: false, rules: false, info: null, watch: null, pick: null, prevSigs: {} };
    let busy = false, toastTimer = null, drag = null;
    const ac = new AbortController(); const sig = { signal: ac.signal };   // tous les écouteurs partent avec la partie (sinon ils s'empilent à chaque partie)
    const snd = (n) => { try { window.PPAudio && window.PPAudio.sfx(n); } catch (e) { /* le son ne doit jamais gêner le jeu */ } };
    let fresh = {};   // emplacements que chaque adversaire vient de changer (mis en évidence)

    const view = () => session.view();
    const rewardLine = (v) => (v.reward && v.reward.rank && v.reward.players > 2 ? `<p>Tu finis <b>${v.reward.rank === 1 ? '1er' : v.reward.rank + 'e'}</b> sur ${v.reward.players}.</p>` : '') + rewardCore(v);
    const rewardCore = (v) => !v.reward ? '' : v.reward.timeout ? '<p class="note">Temps écoulé : pas de nuggets pour cette partie.</p>' : v.reward.resigned ? '<p class="note">Tu as abandonné : pas de nuggets pour cette partie.</p>' : `<p><b>+${v.reward.gain} 🍗</b> ajoutés à ta réserve${v.reward.overflow > 0 ? `<br><span class="note">+${v.reward.overflow} 🍗 de plus comptent pour ton score et le classement (plafond de la réserve du jour atteint).</span>` : ''}</p>${v.reward.plume ? `<p><b>+${v.reward.plume} 🪶</b> plume d'or pour ta victoire !</p>` : v.reward.plume_capped ? '<p class="note">Plafond de plumes d\'or du jour atteint.</p>' : ''}`;
    // Chrono (parties chronométrées) : temps restant du joueur i, d'après l'heure du serveur.
    const fmt = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
    const skewOf = (v) => { if (v.clock && v.clock.now !== ui.clkNow) { ui.clkNow = v.clock.now; ui.skew = Date.parse(v.clock.now) - Date.now(); ui.claimed = false; } return ui.skew || 0; };
    const leftOf = (v, i) => { const c = v.clock; let l = c.left[i]; if (v.winner === null && c.turn === i) l -= Date.now() + skewOf(v) - Date.parse(c.since); return l; };
    const clockTimer = setInterval(() => {
      const v = view(); if (!v || !v.clock || v.winner !== null) return;
      v.players.forEach((_, i) => { const el = root.querySelector(`[data-clk="${i}"]`); if (el) { const l = leftOf(v, i); el.textContent = fmt(l); el.classList.toggle('low', l <= 30000); } });
      if (leftOf(v, v.clock.turn) <= 0 && !ui.claimed && session.claimTimeout) { ui.claimed = true; session.claimTimeout().then((r) => { if (!r || !r.view) setTimeout(() => { ui.claimed = false; }, 2500); }).catch(() => { ui.claimed = false; }); }
    }, 500);
    const canAct = (v) => !v.passing && v.winner === null && v.turn === v.me && !busy && !(v.players[v.me] && v.players[v.me].out);
    // Adversaire affiché : celui choisi avec les flèches, sinon celui qui joue, sinon le suivant dans l'ordre des tours.
    const opps = (v) => v.players.map((_, i) => i).filter((i) => i !== v.me);
    function watchedOf(v) {
      const o = opps(v); if (ui.watch != null && o.includes(ui.watch)) return ui.watch;
      if (v.turn !== v.me) return v.turn;
      for (let k = 1; k < v.players.length; k++) { const i = (v.me + k) % v.players.length; if (!v.players[i].out) return i; }
      return o[0];
    }
    // Jouer une carte ou cuire : si l'effet vise un joueur et qu'il y a le choix, on demande d'abord qui viser.
    function doPlay(uid, slot) {
      const v = view(); const card = v.players[v.me].hand.find((c) => c.uid === uid);
      const ch = card && G.canPlay(v, v.me, card, slot) === null ? G.playTargets(v, v.me, uid) : [];
      if (ch.length > 1) { ui.pick = { type: 'play', uid, slot, choices: ch, title: 'Qui espionner ?' }; render(); return; }
      act(() => session.play(uid, slot), 'play');
    }
    function doCollect(slot) {
      const v = view(); const ch = G.collectTargets(v, v.me, slot);
      if (ch.length > 1) { ui.pick = { type: 'collect', slot, choices: ch, title: 'À qui voler des nuggets ?' }; render(); return; }
      act(() => session.collect(slot), 'cook');
    }

    const sigOf = (sl) => [sl.egg, sl.chick, sl.hen].map((c) => (c ? c.uid || c.id : '')).join('|');
    function slotHtml(v, pi, i, mine, targets) {
      const sl = v.players[pi].slots[i];
      const layers = [sl.egg, sl.chick, sl.hen].filter(Boolean);
      const gold = G.isChainGold(sl) || G.isHenGold(sl);
      const isTarget = mine && targets.slots.includes(i);
      const freshCls = pi !== v.me && fresh[pi] && fresh[pi].has(i) ? ' fresh' : '';
      const stack = layers.map((c, k) => `<div class="layer${k === layers.length - 1 ? freshCls : ''}" data-id="${c.id}" style="left:calc(var(--cw)*${(k * 0.17).toFixed(2)});top:calc(var(--cw)*${(k * 0.14).toFixed(2)});z-index:${k}"><img src="${imgOf(c.id)}" alt="" draggable="false"></div>`).join('');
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
    function boardHtml(v, pi, mine, label, nav) {
      const targets = mine && ui.selected ? G.targets(v, pi, ui.selected) : { slots: [], direct: false };
      const slots = v.players[pi].slots.map((_, i) => slotHtml(v, pi, i, mine, targets)).join('');
      const arrows = nav ? '<span class="wnav"><button data-act="wprev" aria-label="Adversaire précédent">‹</button><button data-act="wnext" aria-label="Adversaire suivant">›</button></span>' : '';
      return `<section class="board ${mine ? 'mine' : 'theirs'} ${pi === v.me ? 'own' : ''} ${v.players[pi].out ? 'gone' : ''}"><span class="who">${label}</span>${arrows}${factoryHtml(v, pi, mine, targets)}${slots}</section>`;
    }

    // Petit plateau d'un adversaire (parties à 3 ou plus) : usine + emplacements, carte du dessus et nombre de cartes empilées.
    function miniHtml(v, pi, names) {
      const p = v.players[pi];
      const cell = (layers, k) => {
        const top = layers[layers.length - 1]; const sl = k > 0 ? p.slots[k - 1] : null;
        const gold = sl && (G.isChainGold(sl) || G.isHenGold(sl)); const fr = sl && fresh[pi] && fresh[pi].has(k - 1);
        return `<div class="mcell ${k === 0 ? 'mfac' : ''} ${gold ? 'gold' : ''} ${fr ? 'fresh' : ''}">${top ? `<img src="${imgOf(top.id)}" alt="${esc(nameOf(top.id))}" draggable="false" data-id="${top.id}">` : ''}${layers.length > 1 ? `<i>${layers.length}</i>` : ''}</div>`;
      };
      const cells = [p.factory ? [p.factory] : []].concat(p.slots.map((sl) => [sl.egg, sl.chick, sl.hen].filter(Boolean)));
      return `<div class="mini ${v.turn === pi && v.winner === null ? 'turn' : ''} ${p.out ? 'gone' : ''}" data-zoom="${pi}" role="button" aria-label="Plateau de ${esc(names[pi])}">
        <div class="mtop"><span class="mname">${esc(names[pi])}</span><span class="mstat"><b class="mn">${p.nuggets} 🍗</b><span class="mh">✋${p.handCount}</span>${v.clock && !p.out ? `<span class="clk" data-clk="${pi}">${fmt(leftOf(v, pi))}</span>` : ''}${p.out ? '<span class="mh">parti</span>' : ''}</span></div>
        <div class="mrow">${cells.map(cell).join('')}</div></div>`;
    }
    // Autour de la table : je suis en bas, les autres dans le sens des tours (gauche, haut, droite).
    // Les plateaux sont tous à la même échelle (--k) ; ceux du haut sont à l'envers, ceux des côtés couchés vers le centre.
    const defaultLeft = (m) => (m <= 2 ? 0 : m <= 5 ? 1 : 2);
    function seatsHtml(v, names) {
      const n = v.players.length; const order = Array.from({ length: n - 1 }, (_, k) => (v.me + k + 1) % n); const m = order.length;
      const nl = ui.plan && ui.plan.m === m ? ui.plan.nl : defaultLeft(m); const nt = m - 2 * nl;
      const left = order.slice(0, nl).reverse(), top = order.slice(nl, nl + nt), right = order.slice(nl + nt);   // à gauche, le plus proche de moi est en bas
      const seat = (cls, list) => `<section class="opps seat ${cls}" ${list.length ? '' : 'hidden'}>${list.map((pi) => `<div class="sbox">${miniHtml(v, pi, names)}</div>`).join('')}</section>`;
      return seat('seat-l', left) + seat('seat-t', top) + seat('seat-r', right);
    }
    // Pioche et défausse (dos de cartes) : on glisse une carte sur la défausse pour la défausser.
    function pileHtml(v, kind) {
      return kind === 'deck'
        ? `<div class="dpile deck"><div class="dback"><img src="assets/cards/dos.png" alt="" draggable="false"></div><span>Pioche ${v.deckCount}</span></div>`
        : `<div class="dpile pile-discard ${v.discardCount ? '' : 'empty'}"><div class="dback"><img src="assets/cards/dos.png" alt="" draggable="false"></div><span>Défausse ${v.discardCount}</span></div>`;
    }
    const pilesHtml = (v) => `<div class="piles">${pileHtml(v, 'deck')}${pileHtml(v, 'discard')}</div>`;
    // Milieu de la table : pioche, défausse (on y glisse une carte pour la défausser) et classement.
    function centerHtml(v, names, middle) {
      const n = v.players.length; const win = v.win || (v.rules ? v.rules.CONFIG.WIN : 20);
      const idx = v.players.map((_, i) => i).sort((a, b) => (v.players[a].out ? 1 : 0) - (v.players[b].out ? 1 : 0) || v.players[b].nuggets - v.players[a].nuggets || a - b);
      const rank = idx.map((i, r) => `<li class="${i === v.me ? 'me' : ''} ${v.turn === i && v.winner === null ? 'turn' : ''} ${v.players[i].out ? 'out' : ''}"><span class="rk">${r + 1}</span><span class="rn">${esc(names[i])}</span><b>${v.players[i].nuggets}</b></li>`).join('');
      return `<div class="center">
        <div class="ranking"><h3>Classement · but ${win} 🍗</h3><ol class="rank" style="--rows:${Math.ceil(n / (n > 4 ? 2 : 1))}">${rank}</ol></div>
        ${pilesHtml(v)}
        ${middle}</div>`;
    }
    // Ajuste l'échelle des plateaux adverses et leur répartition pour que tout tienne, de façon uniforme.
    const MW = 160, MH = 82, SW = 86, SH = 192, GP = 6, KMAX = 1.7, KMIN = 0.5;
    function fitTable() {
      const g = $('.game.multi', root); if (!g || !g.clientWidth) return;
      const m = +g.dataset.opps; const W = g.clientWidth, H = g.clientHeight;
      const wide = W / H > 1.25; g.classList.toggle('wide', wide);
      const cs = getComputedStyle(g); const Wt = W - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), Ht = H - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const bar = $('.bar', g).offsetHeight, mine = $('.board.own', g).offsetHeight, hand = $('.hand', g).offsetHeight;
      const kOf = (nl, nt) => {
        const ks = [KMAX];
        if (!wide) {
          const th = Ht - bar - mine - hand - 3 * GP;   // hauteur de la table
          if (nt) ks.push((Wt - (nt - 1) * GP) / (nt * MW), (th - GP - 250) / MH);
          if (nl) ks.push((th - (nl - 1) * GP - (nt ? GP : 0)) / (nl * SH + (nt ? MH : 0)), (Wt - 190 - 2 * GP) / (2 * SW));
        } else {
          const hs = Ht - bar - GP;   // hauteur des côtés
          if (nt) ks.push((Wt - (nl ? 2 * GP : 0) - (nt - 1) * GP) / (nt * MW + (nl ? 2 * SW : 0)), (hs - mine - hand - 4 * GP - 84) / MH);
          if (nl) ks.push((hs - (nl - 1) * GP) / (nl * SH));
        }
        return Math.min(...ks);
      };
      const cands = []; for (let nl = 0; nl <= 3 && 2 * nl <= m; nl++) cands.push({ nl, k: kOf(nl, m - 2 * nl) });
      const best = Math.max(...cands.map((c) => c.k)); const def = defaultLeft(m);
      const pick = cands.filter((c) => c.k >= best * 0.97).sort((a, b) => Math.abs(a.nl - def) - Math.abs(b.nl - def))[0];
      const k = Math.max(KMIN, Math.min(KMAX, pick.k)); ui.k = k; g.style.setProperty('--k', k.toFixed(3));
      if (!ui.plan || ui.plan.m !== m || ui.plan.nl !== pick.nl) {
        ui.plan = { m, nl: pick.nl };
        if (ui.ctx) { root.querySelectorAll('.table > .seat').forEach((x) => x.remove()); $('.table', g).insertAdjacentHTML('afterbegin', seatsHtml(ui.ctx.v, ui.ctx.names)); }
      }
    }

    function render() {
      const v = view(); if (v.rules) G.setRules(v.rules);
      const me = v.me, many = v.players.length > 2;
      if (ui.lastTurn !== undefined && ui.lastTurn !== v.turn) ui.watch = null;   // à chaque nouveau tour, on suit le joueur qui joue
      const op = watchedOf(v);
      // ce que les adversaires viennent de poser (mis en évidence) + sons / vibration aux changements de tour et à la fin
      fresh = {}; let anyFresh = false;
      v.players.forEach((p, pi) => {
        if (pi === me) return; const sigs = p.slots.map(sigOf); const prev = ui.prevSigs[pi]; const set = new Set();
        if (prev && prev.length === sigs.length) sigs.forEach((s, i) => { if (s !== prev[i] && s.replace(/\|/g, '')) set.add(i); });
        ui.prevSigs[pi] = sigs; fresh[pi] = set; if (set.size) anyFresh = true;
      });
      if (anyFresh && !session.local) snd('oppPlay');
      if (!session.local && v.winner === null && !v.passing && ui.lastTurn !== undefined && ui.lastTurn !== v.me && v.turn === v.me) { snd('turn'); try { navigator.vibrate && navigator.vibrate(60); } catch (e) { /* rien */ } }
      ui.lastTurn = v.turn;
      if (v.winner !== null && !ui.ended) { ui.ended = true; snd(session.local || v.winner === v.me ? 'win' : 'lose'); } const names = session.names ? session.names() : v.players.map((_, i) => `Joueur ${i + 1}`);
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
      else if (v.players[me].out) status = 'Tu as quitté la partie : elle continue pour les autres.';
      else if (ui.inspect) status = '💡 Touche la carte dont tu veux lire l\'effet';
      else if (v.turn !== me) status = `Tour de ${esc(names[v.turn])}…`;
      else if (ui.discardMode) status = 'Touche la carte à défausser';
      else if (sel && direct) status = `Appuie sur « Jouer » (ou glisse ${esc(nameOf(sel.id))} sur ton plateau)`;
      else if (sel) status = `Glisse ${esc(nameOf(sel.id))} sur un emplacement vert, ou touche-le`;
      else if (v.actionUsed) status = v.extraHen > 0 ? 'Blé : pose une Poule en plus, ou termine ton tour' : (v.objectUsed ? 'Action faite. Termine ton tour' : 'Action faite. Un objet à jouer ? Sinon termine ton tour');
      else status = v.objectUsed ? 'À toi : joue une carte, cuis une Poule ou défausse' : 'À toi : joue une carte, cuis une Poule ou défausse (et un objet en plus si tu veux)';
      const infoId = ui.info || (sel && sel.id);
      const info = infoId ? `<b>${esc(nameOf(infoId))}</b> · ${esc((G.def({ id: infoId }) || {}).text || '')}` : '';
      const win = v.win || (v.rules ? v.rules.CONFIG.WIN : 20);
      const pill = (pi) => `<span class="pill ${v.turn === pi ? 'active' : ''} ${v.players[pi].out ? 'out' : ''} ${many && pi === op ? 'watched' : ''}" ${many && pi !== me ? `data-watch="${pi}"` : ''}>${esc(names[pi])} <b>${v.players[pi].nuggets}</b>${many ? '' : '/' + win} 🍗${v.clock && !v.players[pi].out ? ` <span class="clk" data-clk="${pi}">${fmt(leftOf(v, pi))}</span>` : ''}</span>`;
      const canPlayDirect = mineTurn && direct && G.targets(v, me, ui.selected).direct;
      const middle = `<div class="middle"><div class="status">${status}</div><div class="info">${info}</div>
          <div class="actions">
            <button data-act="play" ${canPlayDirect ? '' : 'disabled'}>Jouer</button>
            <button data-act="end" ${mineTurn && (v.actionUsed || hand.length === 0) ? '' : 'disabled'}>Fin du tour</button></div></div>`;
      ui.ctx = { v, names };
      root.innerHTML = `<div class="game ${many ? 'multi' : ''} ${ui.discardMode ? 'discard-mode' : ''} ${ui.inspect ? 'inspect' : ''}" ${many ? `data-opps="${v.players.length - 1}" style="--k:${(ui.k || 1).toFixed(3)}"` : ''}>
        <header class="bar">${opts.onBack ? '<button data-act="back" class="ghost">‹ Menu</button>' : ''}<div class="score ${many ? 'many' : ''}">${(many ? [me] : v.players.map((_, i) => i)).map((i) => pill(i)).join('')}${many ? `<span class="pill goal">but ${win} 🍗</span>` : ''}</div>
          <div class="bar-btns"><button data-act="bulb" class="bulb-main ${ui.inspect ? 'on' : ''}" aria-label="Lire l'effet d'une carte">💡</button><button data-act="log" class="ghost">Journal</button><button data-act="rules" class="ghost">?</button>${window.PPAudio ? `<button data-act="sound" class="ghost" aria-label="Musique">${window.PPAudio.prefs().music ? '🔊' : '🔇'}</button>` : ''}</div></header>
        ${many ? `<div class="table">${seatsHtml(v, names)}${centerHtml(v, names, middle)}</div>` : `${boardHtml(v, op, false, `${esc(names[op])} <b class="mn">${v.players[op].nuggets} 🍗</b> · ${v.players[op].out ? 'a quitté la partie' : `✋${v.players[op].handCount}`}`)}<div class="duo-mid">${pileHtml(v, 'deck')}${middle}${pileHtml(v, 'discard')}</div>`}
        ${boardHtml(v, me, mineTurn, `${esc(names[me])}${v.passing ? '' : ' (toi)'}<b class="mn">${v.players[me].nuggets} 🍗</b>`)}
        <div class="hand">${handHtml}</div>
        <div id="overlay" class="overlay" ${overlayHtml(v, names) ? '' : 'hidden'}>${overlayHtml(v, names)}</div>
      </div>`;
      if (many) fitTable();
    }

    const KIND = { egg: 'Oeuf', chick: 'Poussin', infiltre: 'Poussin déguisé en Poule', hen: 'Poule', factory: 'Usine', instant: 'Objet : nuggets', ble: 'Objet : bonus' };
    function cardModal(id) {
      const d = G.def({ id }) || {}; const cfg = (view().rules && view().rules.CONFIG) || {}; const serie = d.series || (d.gold ? 'or' : null);
      return `<div class="modal cardinfo"><img src="${imgOf(id)}" alt="${esc(d.name || id)}"><h2>${esc(d.name || id)}</h2><p class="note">${esc(KIND[d.kind] || '')}${serie ? ' · série ' + esc(((cfg.SERIES || {})[serie] || {}).name || serie) : ''}</p><p>${esc(d.text || 'Pas de description.')}</p><button class="big" data-act="closeoverlay">Fermer</button></div>`;
    }

    function overlayHtml(v, names) {
      const W = v.rules ? v.rules.CONFIG : { WIN: 20, HAND: 5, GOLD_MULT: 3 };
      const board = v.standings && v.players.length > 2 ? `<ol class="standings">${v.standings.map((i) => `<li class="${i === v.me ? 'me' : ''}">${esc(names[i])} · ${v.players[i].out ? 'parti' : `${v.players[i].nuggets} 🍗`}</li>`).join('')}</ol>` : '';
      if (v.winner !== null) return `<div class="modal"><h2>🏆 ${esc(names[v.winner])} gagne !</h2><p>${v.players[v.winner].nuggets} nuggets en ${v.turnCount} tours.</p>${board}${rewardLine(v)}${session.restart ? '<button class="big" data-act="restart">Rejouer</button>' : ''}<button class="big" data-act="back">Menu</button></div>`;
      if (v.players[v.me].out && !v.passing) return `<div class="modal"><h2>Tu as quitté la partie</h2><p>Elle continue pour les autres joueurs. Pas de nuggets pour cette partie.</p><button class="big" data-act="back">Menu</button></div>`;
      if (v.reveal) return `<div class="modal"><h2>🕵️ Main de ${esc(names[v.reveal.of != null ? v.reveal.of : (v.me === 0 ? 1 : 0)])}</h2>${session.local ? `<p>${esc(names[v.me])} seul regarde l'écran !</p>` : ''}<div class="row">${v.reveal.cards.map((id) => `<img src="${imgOf(id)}" alt="${esc(nameOf(id))}">`).join('') || '<em>Main vide</em>'}</div><button class="big" data-act="ack">J'ai vu</button></div>`;
      if (v.passing) return `<div class="modal"><h2>${esc(names[v.me])}, à toi !</h2><p>${esc(v.passMsg || '')}</p><p>Passe l'écran, puis touche le bouton.</p><button class="big" data-act="go">Je suis ${esc(names[v.me])}</button></div>`;
      if (ui.pick) return `<div class="modal"><h2>${esc(ui.pick.title)}</h2><div class="pick-list">${ui.pick.choices.map((i) => `<button class="big" data-act="pick" data-to="${i}">${esc(names[i])} · ${v.players[i].nuggets} 🍗 · main ${v.players[i].handCount}</button>`).join('')}</div><button class="ghost" data-act="unpick">Annuler</button></div>`;
      if (ui.card) return cardModal(ui.card);
      if (ui.zoom != null && v.players[ui.zoom]) { const z = v.players[ui.zoom]; return `<div class="modal zoom"><h2>${esc(names[ui.zoom])}</h2><p class="note">${z.out ? 'A quitté la partie' : `${z.nuggets} 🍗 · ${z.handCount} cartes en main`}</p>${boardHtml(v, ui.zoom, false, '')}<button class="big" data-act="closeoverlay">Fermer</button></div>`; }
      if (ui.log) return `<div class="modal"><h2>Journal</h2><div class="logtext">${v.log.slice().reverse().map((l) => `<div>${esc(l)}</div>`).join('')}</div><button class="big" data-act="closeoverlay">Fermer</button></div>`;
      if (ui.rules) return `<div class="modal"><h2>Règles</h2><ul>
        <li>Premier à <b>${v.win || W.WIN} nuggets</b>.${v.players.length > 2 ? ` Partie à ${v.players.length} : les plateaux de tous les adversaires sont en haut ; touche-en un pour l'agrandir (le chiffre sur une carte = cartes empilées). Tourne ton téléphone en paysage pour plus de place. Les cartes qui visent un joueur (Poul'espion, Poule pirate) te demandent qui viser.` : ''}</li>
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
        else if (a === 'pick' && ui.pick) { const p = ui.pick; ui.pick = null; const to = +btn.dataset.to; act(() => (p.type === 'play' ? session.play(p.uid, p.slot, to) : session.collect(p.slot, to)), p.type === 'play' ? 'play' : 'cook'); }
        else if (a === 'unpick') { ui.pick = null; render(); }
        else if (a === 'wprev' || a === 'wnext') { const o = opps(v); const k = o.indexOf(watchedOf(v)); ui.watch = o[(k + (a === 'wnext' ? 1 : o.length - 1)) % o.length]; render(); }
        else if (a === 'bulb') { ui.inspect = !ui.inspect; ui.selected = null; ui.discardMode = false; render(); }
        else if (a === 'log') { ui.log = true; render(); }
        else if (a === 'rules') { ui.rules = true; render(); }
        else if (a === 'sound') { window.PPAudio.toggleMusic(); render(); }
        else if (a === 'closeoverlay') { ui.log = ui.rules = false; ui.card = null; ui.zoom = null; render(); }
        else if (a === 'discard') { ui.discardMode = !ui.discardMode; ui.selected = null; render(); }
        else if (a === 'end') act(() => session.end(), 'click');
        else if (a === 'play' && ui.selected) doPlay(ui.selected, 0);
        return;
      }
      const wp = e.target.closest('[data-watch]'); if (wp) { ui.watch = +wp.dataset.watch; render(); return; }
      if (ui.inspect) { const t = e.target.closest('[data-id]'); if (t && !t.classList.contains('back')) { ui.card = t.dataset.id; ui.inspect = false; render(); } return; }
      const zm = e.target.closest('[data-zoom]'); if (zm) { ui.zoom = +zm.dataset.zoom; render(); return; }   // agrandir le plateau d'un adversaire
      const lay = e.target.closest('.layer[data-id]');
      if (lay && !ui.selected) { ui.card = lay.dataset.id; render(); return; }
      if (!canAct(v)) return;
      if (e.target.closest('.dpile.pile-discard')) { if (ui.selected) act(() => session.discard(ui.selected), 'discard'); else toast('Choisis une carte, puis touche la défausse (ou glisse la carte dessus)'); return; }
      const col = e.target.closest('[data-collect]');
      if (col) { doCollect(+col.dataset.collect); return; }
      const handCard = e.target.closest('.hand .card:not(.back)');
      if (handCard && ui.discardMode) { act(() => session.discard(+handCard.dataset.uid), 'discard'); return; }
      const slot = e.target.closest('.slot[data-slot]');
      if (slot && +slot.dataset.owner === v.me && ui.selected) { doPlay(ui.selected, +slot.dataset.slot); return; }
      const fac = e.target.closest('.slot.factory');
      if (fac && +fac.dataset.owner === v.me && ui.selected) { doPlay(ui.selected, 0); return; }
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
        else if (slot && +slot.dataset.owner === v.me) doPlay(uid, +slot.dataset.slot);
        else if (fac && +fac.dataset.owner === v.me) doPlay(uid, 0);
        else if (mineBoard && ['instant', 'ble', 'factory'].includes(kind)) doPlay(uid, 0);
        else { ui.selected = uid; render(); }
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up, { once: true }); window.addEventListener('pointercancel', up, { once: true });
    }, sig);

    window.addEventListener('resize', () => requestAnimationFrame(fitTable), sig);
    session.onChange = render;
    render();
    return { render, destroy() { ac.abort(); clearInterval(clockTimer); clearTimeout(toastTimer); root.innerHTML = ''; session.onChange = null; } };
  }
  window.PPBoard = { mount, imgOf };
})();
