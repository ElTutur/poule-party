// Partie locale : 2 joueurs sur le même écran, avec un écran de passage entre les tours.
(function () {
  const G = window.PPGame;
  const KEY = 'pp-local-game';
  const readSaved = () => { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && d.S && d.S.winner === null ? d : null; } catch (e) { return null; } };
  // Une partie seule (2 joueurs, 1 écran) peut être quittée et reprise : l'état est gardé dans le navigateur.
  function LocalSession(saved) {
    let S, as, passing, passMsg;
    function persist() { try { if (S.winner !== null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify({ S, as, passing, passMsg })); } catch (e) { /* stockage indisponible */ } }
    function start() { S = G.createGame(); as = 0; passing = true; passMsg = 'La partie commence !'; persist(); }
    if (saved) { try { S = G.restore(saved.S); as = saved.as; passing = saved.passing; passMsg = saved.passMsg; } catch (e) { start(); } } else start();
    function after() {
      if (S.winner === null && S.turn !== as && !S.reveal) { as = S.turn; passing = true; passMsg = S.log[S.log.length - 2] || ''; }
    }
    const wrap = (r) => { if (r.ok) { after(); persist(); } return r; };
    const s = {
      local: true, onChange: null,
      names: () => ['Joueur 1', 'Joueur 2'],
      view() { const v = G.publicView(S, as); v.passing = passing; v.passMsg = passMsg; return v; },
      play: (uid, slot, target) => wrap(G.play(S, as, uid, slot, target)),
      collect: (slot, target) => wrap(G.collect(S, as, slot, target)),
      discard: (uid) => wrap(G.discardDraw(S, as, uid)),
      end: () => wrap(G.end(S, as)),
      ack() { G.ackReveal(S); after(); persist(); return { ok: true }; },
      go() { passing = false; persist(); },
      restart() { start(); },
    };
    return s;
  }
  LocalSession.saved = readSaved;
  window.PPLocalSession = LocalSession;
})();
