// Logique de Poule Party, sans aucun accès à l'écran : réutilisable côté serveur pour le mode en ligne.
(function (root) {
  const C = (typeof module !== 'undefined' && module.exports) ? require('./cards.js') : root.PPCards;
  let { CONFIG, DEFS, DECK } = C;
  // Les règles (cartes, paquet, valeurs) peuvent être remplacées, par exemple par celles de la base de données.
  function setRules(r) { if (r.CONFIG) CONFIG = r.CONFIG; if (r.DEFS) DEFS = r.DEFS; if (r.DECK) DECK = r.DECK; }

  let uid = 0;
  const makeCard = (id) => ({ uid: ++uid, id });
  const def = (card) => DEFS[card.id];

  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const emptySlot = () => ({ egg: null, chick: null, hen: null });

  function draw(s) {
    if (s.deck.length === 0 && s.discard.length > 0) { s.deck = shuffle(s.discard, s.rng); s.discard = []; }
    return s.deck.pop() || null;
  }
  function refill(s, pi) {
    const p = s.players[pi];
    while (p.hand.length < CONFIG.HAND) { const c = draw(s); if (!c) break; p.hand.push(c); }
  }

  const MIN_PLAYERS = 2, MAX_PLAYERS = 8;
  const clampPlayers = (n) => Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, (n | 0) || MIN_PLAYERS));
  // Seuil de victoire : WIN_BY_PLAYERS[n] si l'admin l'a réglé pour ce nombre de joueurs, sinon WIN.
  function winFor(n) { const t = CONFIG.WIN_BY_PLAYERS; const v = t && Number(t[n]); return v > 0 ? v : CONFIG.WIN; }

  // opts.players : nombre de joueurs (2 à 8, 2 par défaut) ; opts.first : qui commence (0 par défaut).
  function createGame(opts = {}) {
    const rng = opts.rng || Math.random;
    const n = clampPlayers(opts.players);
    const deck = [];
    for (const id in DECK) for (let i = 0; i < DECK[id]; i++) deck.push(makeCard(id));
    const s = {
      players: Array.from({ length: n }, () => ({ hand: [], nuggets: 0, slots: Array.from({ length: CONFIG.SLOTS }, emptySlot), factory: null, out: false })),
      deck: shuffle(deck, rng), discard: [], turn: Math.max(0, Math.min(n - 1, opts.first | 0)), actionUsed: false, objectUsed: false, extraHen: 0,
      winner: null, turnCount: 1, reveal: null, log: [], rng, win: winFor(n), eliminated: [],
      rules: { CONFIG, DEFS, DECK },
    };
    for (let i = 0; i < n; i++) refill(s, i);
    return s;
  }

  // Joueurs encore en jeu, adversaires, voisins (dans l'ordre des tours, joueurs éliminés sautés).
  const alive = (s) => s.players.map((_, i) => i).filter((i) => !s.players[i].out);
  const opponents = (s, pi) => alive(s).filter((i) => i !== pi);
  function neighbors(s, pi) {
    const a = alive(s); const k = a.indexOf(pi);
    if (k < 0 || a.length < 2) return { left: null, right: null };
    return { left: a[(k - 1 + a.length) % a.length], right: a[(k + 1) % a.length] };
  }
  // Cibles permises pour un effet : 'adversaire' (n'importe lequel, par défaut), 'gauche', 'droite', 'voisins'.
  function allowedTargets(s, pi, mode) {
    const nb = neighbors(s, pi);
    if (mode === 'gauche') return nb.left != null ? [nb.left] : [];
    if (mode === 'droite') return nb.right != null ? [nb.right] : [];
    if (mode === 'voisins') return [...new Set([nb.left, nb.right].filter((x) => x != null))];
    return opponents(s, pi);
  }
  // Choisit la cible : celle donnée (si permise), ou la seule possible. Renvoie { target } ou { error } ; target null = aucune cible.
  function resolveTarget(cands, target, what) {
    if (target != null && target !== '') {
      const t = +target; return cands.includes(t) ? { target: t } : { error: 'Cible impossible' };
    }
    if (cands.length === 0) return { target: null };
    if (cands.length === 1) return { target: cands[0] };
    return { error: `Choisis ${what}` };
  }
  function nextSeat(s, from) {
    const n = s.players.length;
    for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (!s.players[i].out) return i; }
    return from;
  }

  // Séries (or, et les suivantes) : chaque carte peut appartenir à une série. Une Poule rapporte le bonus de sa série
  // seulement si l'Oeuf, le Poussin et la Poule sont tous de cette série. Les cartes d'une série se posent aussi sur des cartes
  // classiques : la suite est alors brisée et la Poule compte comme classique. Poul'épique : bonus dès que l'Oeuf dessous est d'une série.
  const serOf = (card) => { const d = def(card); return d.series || (d.gold ? 'or' : null); };
  const seriesInfo = (id) => (CONFIG.SERIES && CONFIG.SERIES[id]) || {};
  const multOf = (id) => seriesInfo(id).mult || CONFIG.GOLD_MULT || 3;
  const chainSeries = (sl) => { if (!sl.egg || !sl.chick) return null; const a = serOf(sl.egg); return a && a === serOf(sl.chick) ? a : null; };
  const slotSeries = (sl) => {
    if (!sl.hen || !sl.egg) return null; const se = serOf(sl.egg); if (!se) return null;
    if (def(sl.hen).epic) return se;
    return sl.chick && serOf(sl.chick) === se && serOf(sl.hen) === se ? se : null;
  };
  const isChainGold = (sl) => !!chainSeries(sl);
  const isHenGold = (sl) => !!slotSeries(sl);
  const slotMult = (sl) => { const se = slotSeries(sl); return se ? multOf(se) : 1; };
  const hasBleTarget = (p) => p.slots.some((sl) => sl.egg && sl.chick && !sl.hen);
  const isObject = (card) => { const k = def(card).kind; return k === 'instant' || k === 'ble'; };
  const hasHen = (p) => p.hand.some((c) => def(c).kind === 'hen');
  // Le Blé n'est jouable que s'il y a une Poule en main ET un Poussin sans Poule où la poser.
  const bleUsable = (p) => hasBleTarget(p) && hasHen(p);
  const find = (p, cardUid) => p.hand.find((c) => c.uid === cardUid);
  const log = (s, msg) => { s.log.push(msg); if (s.log.length > 60) s.log.shift(); };
  const who = (pi) => `Joueur ${pi + 1}`;

  // Retourne null si le coup est permis, sinon la raison du refus.
  function canPlay(s, pi, card, slotIdx) {
    if (s.winner !== null) return 'Partie terminée';
    if (pi !== s.turn) return "Ce n'est pas ton tour";
    if (s.players[pi].out) return 'Tu as quitté la partie';
    const p = s.players[pi]; const d = def(card); const k = d.kind;
    // Les objets se jouent en plus de l'action, un seul par tour.
    if (k === 'instant' || k === 'ble') {
      if (s.objectUsed) return 'Un seul objet par tour';
      if (k === 'ble') return bleUsable(p) ? null : (hasHen(p) ? 'Blé : aucun Poussin sans Poule' : 'Blé : il te faut une Poule en main');
      return null;
    }
    const usesExtra = k === 'hen' && s.extraHen > 0;
    if (!usesExtra && s.actionUsed) return 'Action déjà utilisée ce tour';
    if (k === 'factory') return null;
    const sl = p.slots[slotIdx];
    if (!sl) return 'Choisis un emplacement';
    if (k === 'egg') return sl.egg ? 'Emplacement occupé' : null;
    if (k === 'chick') {
      if (!sl.egg || sl.chick || sl.hen) return 'Il faut un Oeuf libre';
      return null;
    }
    if (k === 'infiltre') return (sl.egg && !sl.chick && !sl.hen) ? null : 'Il faut un Oeuf libre';
    if (k === 'hen') {
      if (!sl.egg || !sl.chick || sl.hen) return 'Il faut un Poussin sans Poule';
      return null;
    }
    return 'Carte inconnue';
  }

  const winOf = (s) => (s.win > 0 ? s.win : CONFIG.WIN);
  function checkWin(s, pi) { if (s.players[pi].nuggets >= winOf(s)) { s.winner = pi; log(s, `${who(pi)} gagne avec ${s.players[pi].nuggets} nuggets !`); } }

  function endTurn(s) {
    refill(s, s.turn);
    s.turn = nextSeat(s, s.turn); s.actionUsed = false; s.objectUsed = false; s.extraHen = 0; s.turnCount++;
    log(s, `Tour du ${who(s.turn)}`);
  }
  // Après l'action, le tour attend le bouton « Fin du tour » tant qu'un objet est encore jouable (ou une pose de Poule en plus grâce au Blé).
  function canContinue(s) {
    const p = s.players[s.turn];
    if (s.extraHen > 0 && hasHen(p) && hasBleTarget(p)) return true;
    return !s.objectUsed && p.hand.some((c) => { const k = def(c).kind; return k === 'instant' || (k === 'ble' && bleUsable(p)); });
  }
  function afterAction(s, pi) {
    checkWin(s, pi);
    if (s.winner === null && s.actionUsed && !canContinue(s)) endTurn(s);
  }

  // target : joueur visé par l'effet de la carte (Poul'espion…), obligatoire seulement s'il y a plusieurs cibles possibles.
  function play(s, pi, cardUid, slotIdx, target) {
    const p = s.players[pi]; const card = find(p, cardUid);
    if (!card) return { ok: false, error: 'Carte absente de la main' };
    const err = canPlay(s, pi, card, slotIdx);
    if (err) return { ok: false, error: err };
    const d = def(card); const k = d.kind;
    let spyOn = null;
    if (k === 'hen' && d.spy) { const r = resolveTarget(allowedTargets(s, pi, d.target), target, 'qui espionner'); if (r.error) return { ok: false, error: r.error }; spyOn = r.target; }
    p.hand.splice(p.hand.indexOf(card), 1);
    let usedAction = true;
    if (k === 'ble') { s.extraHen++; s.objectUsed = true; s.discard.push(card); usedAction = false; log(s, `${who(pi)} joue Blé : une Poule en plus ce tour`); }
    else if (k === 'egg') { p.slots[slotIdx].egg = card; log(s, `${who(pi)} pose ${d.name}`); }
    else if (k === 'chick') {
      p.slots[slotIdx].chick = card; log(s, `${who(pi)} pose ${d.name}`);
      if (d.onPlay) { p.nuggets += d.onPlay; log(s, `${who(pi)} gagne ${d.onPlay} nugget (${d.name})`); }
    }
    else if (k === 'infiltre') { p.slots[slotIdx].hen = card; log(s, `${who(pi)} pose ${d.name} à la place d'une Poule`); }
    else if (k === 'hen') {
      p.slots[slotIdx].hen = card;
      if (s.extraHen > 0) { s.extraHen--; usedAction = false; } 
      log(s, `${who(pi)} pose ${d.name}${isHenGold(p.slots[slotIdx]) ? ` (bonus de la série ${seriesInfo(slotSeries(p.slots[slotIdx])).name || slotSeries(p.slots[slotIdx])})` : ''}`);
      if (d.spy && spyOn != null) { s.reveal = { for: pi, of: spyOn, cards: s.players[spyOn].hand.map((c) => c.id) }; log(s, `${who(pi)} voit la main du ${who(spyOn)}`); }
    }
    else if (k === 'factory') {
      if (p.factory) s.discard.push(p.factory);
      p.factory = card; log(s, `${who(pi)} pose ${d.name}`);
    }
    else if (k === 'instant' && d.fx === 'gamble') {   // Coffre au trésor : pile = +valeur, face = -valeur (jamais sous 0)
      s.objectUsed = true; usedAction = false; s.discard.push(card);
      if (s.rng() < 0.5) { p.nuggets += d.value; log(s, `${who(pi)} ouvre ${d.name} : +${d.value} nuggets !`); }
      else { const lost = Math.min(d.value, p.nuggets); p.nuggets -= lost; log(s, `${who(pi)} ouvre ${d.name} : perd ${lost} nugget${lost > 1 ? 's' : ''}…`); }
    }
    else if (k === 'instant') { p.nuggets += d.value; s.objectUsed = true; usedAction = false; s.discard.push(card); log(s, `${who(pi)} joue ${d.name} : +${d.value} nuggets`); }
    if (usedAction) s.actionUsed = true;
    afterAction(s, pi);
    return { ok: true };
  }

  // Sans victime choisie, la valeur affichée d'un vol est le plus gros vol possible.
  function collectValue(s, pi, slotIdx, target) {
    const p = s.players[pi]; const sl = p.slots[slotIdx];
    if (!sl || !sl.hen || !p.factory) return 0;
    const st = stealOf(s, pi, sl, target); if (st.amount > 0) return st.amount;
    return def(p.factory).value * slotMult(sl);
  }
  // Série qui vole (ex. Pirate) : une Poule de série complète prend `steal` nuggets à la victime choisie à la cuisson, à la place du gain
  // de l'usine. Seuls les adversaires qui ont des nuggets peuvent être visés ; si aucun n'en a (ou si la victime choisie n'en a pas),
  // la cuisson rapporte comme d'habitude. Elle ne prend jamais plus que ce que la victime possède.
  // Renvoie { amount, victim, choices, error } : choices = victimes possibles quand il faut choisir.
  function stealOf(s, pi, sl, target) {
    const se = slotSeries(sl); const n = se ? (seriesInfo(se).steal | 0) : 0;
    if (!(n > 0)) return { amount: 0, victim: null, choices: [] };
    const allowed = allowedTargets(s, pi, seriesInfo(se).target);
    const rich = allowed.filter((i) => s.players[i].nuggets > 0);
    if (target != null && target !== '') {
      const t = +target; if (!allowed.includes(t)) return { amount: 0, victim: null, choices: rich, error: 'Cible impossible' };
      return { amount: Math.min(n, s.players[t].nuggets), victim: t, choices: rich };
    }
    if (rich.length === 0) return { amount: 0, victim: null, choices: [] };
    if (rich.length === 1) return { amount: Math.min(n, s.players[rich[0]].nuggets), victim: rich[0], choices: rich };
    return { amount: Math.max(...rich.map((i) => Math.min(n, s.players[i].nuggets))), victim: null, choices: rich, error: 'Choisis la victime' };
  }
  // Victimes à proposer au joueur avant de cuire (liste vide ou d'un seul joueur : rien à choisir).
  function collectTargets(s, pi, slotIdx) {
    const sl = s.players[pi].slots[slotIdx]; if (!sl || !sl.hen) return [];
    return stealOf(s, pi, sl).choices;
  }
  // Joueurs à proposer avant de jouer une carte qui vise quelqu'un (Poul'espion…).
  function playTargets(s, pi, cardUid) {
    const card = find(s.players[pi], cardUid); if (!card) return [];
    const d = def(card); return d.kind === 'hen' && d.spy ? allowedTargets(s, pi, d.target) : [];
  }
  // Texte du bouton « Cuire » : vol, gain au hasard (Navire) ou gain fixe.
  function collectLabel(s, pi, slotIdx) {
    const p = s.players[pi]; const sl = p.slots[slotIdx]; const f = p.factory && def(p.factory);
    const st = stealOf(s, pi, sl); if (st.amount > 0) return st.victim == null ? `vole ${st.amount} max` : `vole ${st.amount}`;
    if (f && f.fx === 'ship') { const m = slotMult(sl); return `+${Math.max(0, f.value - 1) * m}/+${(f.value + 1) * m}`; }
    return `+${collectValue(s, pi, slotIdx)}`;
  }
  function canCollect(s, pi, slotIdx) {
    if (s.winner !== null || pi !== s.turn || s.actionUsed || s.players[pi].out) return false;
    return collectValue(s, pi, slotIdx) > 0;
  }
  // target : victime d'un vol (Poule pirate), obligatoire seulement s'il y a plusieurs victimes possibles.
  function collect(s, pi, slotIdx, target) {
    if (!canCollect(s, pi, slotIdx)) return { ok: false, error: s.players[pi].factory ? 'Rien à cuire ici' : "Il faut une usine" };
    const p = s.players[pi]; const sl = p.slots[slotIdx];
    const st = stealOf(s, pi, sl, target); if (st.error) return { ok: false, error: st.error };
    const f = def(p.factory); const stolen = st.amount; const victim = st.victim; let gain;
    if (stolen > 0) { gain = stolen; s.players[victim].nuggets -= stolen; }
    else {
      let base = f.value; if (f.fx === 'ship') base = Math.max(0, base + (s.rng() < 0.5 ? 1 : -1));   // Navire : 1 chance sur 2 de +1 ou de -1
      gain = base * slotMult(sl);
    }
    p.nuggets += gain;
    [sl.egg, sl.chick, sl.hen].forEach((c) => c && s.discard.push(c));
    p.slots[slotIdx] = emptySlot();
    s.actionUsed = true; log(s, stolen > 0 ? `${who(pi)} cuit une Poule pirate : vole ${gain} nuggets au ${who(victim)}` : `${who(pi)} cuit une Poule : +${gain} nuggets`);
    afterAction(s, pi);
    return { ok: true };
  }

  function discardDraw(s, pi, cardUid) {
    if (s.winner !== null || pi !== s.turn) return { ok: false, error: "Ce n'est pas ton tour" };
    if (s.actionUsed) return { ok: false, error: 'Action déjà utilisée ce tour' };
    const p = s.players[pi]; const card = find(p, cardUid);
    if (!card) return { ok: false, error: 'Carte absente de la main' };
    p.hand.splice(p.hand.indexOf(card), 1); s.discard.push(card);
    const c = draw(s); if (c) p.hand.push(c);
    s.actionUsed = true; log(s, `${who(pi)} défausse et pioche`);
    afterAction(s, pi);
    return { ok: true };
  }

  function end(s, pi) {
    if (s.winner !== null || pi !== s.turn) return { ok: false, error: "Ce n'est pas ton tour" };
    if (!s.actionUsed && s.players[pi].hand.length > 0) return { ok: false, error: "Utilise ton action d'abord (jouer, cuire ou défausser)" };
    endTurn(s); return { ok: true };
  }

  // Un joueur quitte la partie (abandon, déconnexion, temps écoulé) : ses cartes (main, emplacements, usine) retournent dans la pioche,
  // qui est remélangée ; la partie continue pour les autres. S'il ne reste qu'un joueur, il gagne.
  function leave(s, pi, reason) {
    const p = s.players[pi];
    if (!p || p.out || s.winner !== null) return { ok: false, error: 'Rien à faire' };
    const back = [...p.hand]; p.slots.forEach((sl) => [sl.egg, sl.chick, sl.hen].forEach((c) => c && back.push(c)));
    if (p.factory) back.push(p.factory);
    s.deck = shuffle(s.deck.concat(back), s.rng);
    p.hand = []; p.slots = p.slots.map(emptySlot); p.factory = null; p.out = true; p.outReason = reason || 'abandon';
    (s.eliminated = s.eliminated || []).push(pi);
    if (s.reveal && (s.reveal.for === pi || s.reveal.of === pi)) s.reveal = null;
    log(s, `${who(pi)} ${reason === 'temps' ? "n'a plus de temps" : reason === 'deconnexion' ? 'est parti' : 'abandonne'} : ses cartes retournent dans la pioche`);
    const rest = alive(s);
    if (rest.length === 1) { s.winner = rest[0]; log(s, `${who(rest[0])} gagne : dernier joueur en jeu !`); return { ok: true }; }
    if (s.turn === pi) {
      s.turn = nextSeat(s, pi); s.actionUsed = false; s.objectUsed = false; s.extraHen = 0; s.turnCount++;
      log(s, `Tour du ${who(s.turn)}`);
    }
    return { ok: true };
  }
  // Classement de fin : le gagnant, puis les joueurs restants par nuggets, puis ceux partis (le dernier parti avant le premier).
  function standings(s) {
    const rest = alive(s).filter((i) => i !== s.winner).sort((a, b) => s.players[b].nuggets - s.players[a].nuggets);
    const gone = [...(s.eliminated || [])].reverse();
    return (s.winner != null && !s.players[s.winner].out ? [s.winner] : []).concat(rest, gone);
  }

  // L'interface appelle ceci une fois la main adverse montrée au joueur qui a posé le Poul'espion.
  function ackReveal(s) { s.reveal = null; }

  // Emplacements où la carte peut être posée (pour surligner dans l'interface).
  function targets(s, pi, cardUid) {
    const card = find(s.players[pi], cardUid); if (!card) return { slots: [], direct: false };
    const k = def(card).kind;
    if (k === 'factory' || k === 'instant' || k === 'ble') return { slots: [], direct: canPlay(s, pi, card, 0) === null };
    return { slots: s.players[pi].slots.map((_, i) => i).filter((i) => canPlay(s, pi, card, i) === null), direct: false };
  }

  // Remet un état venu d'un stockage (JSON) en état de jouer : règles, compteur d'identifiants, hasard.
  function restore(s, rng) {
    if (s.rules) setRules(s.rules);
    s.rng = rng || Math.random;
    let m = uid;
    const scan = (c) => { if (c && c.uid > m) m = c.uid; };
    s.deck.forEach(scan); s.discard.forEach(scan);
    s.players.forEach((p) => { p.hand.forEach(scan); scan(p.factory); p.slots.forEach((sl) => { scan(sl.egg); scan(sl.chick); scan(sl.hen); }); });
    uid = m; return s;
  }
  // Ce que le joueur pi a le droit de voir : sa main, pas celle de l'adversaire, pas l'ordre de la pioche.
  function publicView(s, pi) {
    return {
      players: s.players.map((p, i) => ({ nuggets: p.nuggets, slots: p.slots, factory: p.factory, hand: i === pi ? p.hand : [], handCount: p.hand.length, out: !!p.out })),
      playerCount: s.players.length, win: winOf(s), standings: s.winner !== null ? standings(s) : null,
      turn: s.turn, actionUsed: s.actionUsed, objectUsed: !!s.objectUsed, extraHen: s.extraHen, winner: s.winner, turnCount: s.turnCount,
      reveal: s.reveal && s.reveal.for === pi ? s.reveal : null,
      deckCount: s.deck.length, discardCount: s.discard.length, log: s.log.slice(-40),
      rules: { CONFIG, DEFS }, me: pi,
    };
  }

  const api = { MIN_PLAYERS, MAX_PLAYERS, winFor, alive, opponents, neighbors, allowedTargets, playTargets, collectTargets, leave, resign: (s, pi) => leave(s, pi, 'abandon'), standings,
    setRules, restore, publicView, createGame, canPlay, play, collect, canCollect, collectValue, discardDraw, end, targets, ackReveal, isHenGold, isChainGold, slotMult, slotSeries, isObject, collectLabel, def, makeCard, CONFIG, DEFS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PPGame = api;
})(typeof window !== 'undefined' ? window : globalThis);
