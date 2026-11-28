// Partie locale : 2 joueurs sur le même écran, avec un écran de passage entre les tours.
(function () {
  const G = window.PPGame;
  function LocalSession() {
    let S, as, passing, passMsg;
    function start() { S = G.createGame(); as = 0; passing = true; passMsg = 'La partie commence !'; }
    start();
    function after() {
      if (S.winner === null && S.turn !== as && !S.reveal) { as = S.turn; passing = true; passMsg = S.log[S.log.length - 2] || ''; }
    }
    const wrap = (r) => { if (r.ok) after(); return r; };
    const s = {
      local: true, onChange: null,
      names: () => ['Joueur 1', 'Joueur 2'],
      view() { const v = G.publicView(S, as); v.passing = passing; v.passMsg = passMsg; return v; },
      play: (uid, slot) => wrap(G.play(S, as, uid, slot)),
      collect: (slot) => wrap(G.collect(S, as, slot)),
      discard: (uid) => wrap(G.discardDraw(S, as, uid)),
      end: () => wrap(G.end(S, as)),
      ack() { G.ackReveal(S); after(); return { ok: true }; },
      go() { passing = false; },
      restart() { start(); },
    };
    return s;
  }
  window.PPLocalSession = LocalSession;
})();
