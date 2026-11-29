// Tutoriel de bienvenue : quelques écrans pour comprendre le jeu et les menus. Relançable depuis le profil.
(function () {
  const img = (id, cls) => `<img class="tcard ${cls || ''}" src="assets/cards/${id}.png" alt="">`;
  const STEPS = [
    { title: 'Bienvenue sur Poule Party !', body: 'Deux joueurs, une ferme. Le premier qui atteint <b>20 nuggets</b> gagne la partie.', pics: img('dos') },
    { title: 'Fais évoluer tes cartes', body: 'Chaque emplacement monte en trois étapes : pose un <b>Oeuf</b>, puis un <b>Poussin</b> dessus, puis une <b>Poule</b>. Glisse la carte sur un emplacement vert, ou touche-la puis touche l\'emplacement.', pics: `${img('oeuf')}<span class="arrow">›</span>${img('poussin')}<span class="arrow">›</span>${img('poule')}` },
    { title: 'Cuis tes Poules', body: 'Il te faut une <b>Usine</b> à ton emplacement d\'usine. Touche « Cuire » sur une Poule : elle rapporte <b>1 nugget</b>. Le premier à 20 nuggets gagne !', pics: img('usine') },
    { title: 'Une action par tour', body: 'À ton tour : <b>poser une carte</b>, <b>cuire une Poule</b> ou <b>défausser</b> une carte pour en piocher une autre. Tu peux aussi jouer <b>une carte objet</b> en plus de ton action. Un doute sur une carte ? Touche l\'ampoule 💡 en haut, puis la carte : son effet s\'affiche.', pics: img('nugget') },
    { title: 'Ton deck et tes boosters', body: 'Dans <b>Collection</b>, tu composes jusqu\'à 5 decks de 45 cartes et tu équipes celui que tu veux jouer. Gagne des nuggets 🍗 en jouant (les 50 premiers par jour vont dans ta réserve, les suivants comptent pour ton classement) pour ouvrir des <b>boosters</b>. Une victoire rapporte aussi une <b>plume d\'or</b> 🪶, une monnaie rare pour les cartes et boosters spéciaux.', pics: img('dos') },
    { title: 'Les menus', body: '<ul class="tlist"><li><b>Jouer en ligne</b> : partie aléatoire chronométrée, ou partie avec un ami.</li><li><b>Boutique</b> : cartes du jour et offres, payées en nuggets (et plumes d\'or pour les plus rares).</li><li><b>Amis</b> : ajoute des joueurs avec leur code ami et invite-les.</li><li><b>Classement</b> : les joueurs qui ont gagné le plus de nuggets.</li></ul>', pics: '' },
  ];
  function mount(root, { onDone }) {
    let i = 0;
    function render() {
      const s = STEPS[i], last = i === STEPS.length - 1;
      root.innerHTML = `<div class="page tuto"><div class="tdots">${STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
        <div class="tpics">${s.pics}</div><h1>${s.title}</h1><p class="tbody">${s.body}</p><div class="spacer"></div>
        <div class="row2">${i > 0 ? '<button data-t="prev" class="ghost">‹ Précédent</button>' : '<button data-t="skip" class="ghost">Passer</button>'}<button class="big" data-t="${last ? 'done' : 'next'}">${last ? 'C\'est parti !' : 'Suivant ›'}</button></div></div>`;
    }
    root.onclick = (e) => {
      const b = e.target.closest('[data-t]'); if (!b) return; const t = b.dataset.t;
      if (t === 'next') { i++; render(); } else if (t === 'prev') { i--; render(); } else onDone();
    };
    render();
    return { destroy() { root.onclick = null; } };
  }
  window.PPTutorial = { mount, STEPS };
})();
