// Copie le moteur du jeu (js/cards.js, js/game.js et js/decks.js) vers la fonction serveur, pour que le client et le serveur appliquent exactement les mêmes règles.
// À relancer après toute modification de ces deux fichiers :  node tools/sync-engine.js
const fs = require('fs'); const path = require('path');
const dest = path.join(__dirname, '..', 'supabase', 'functions', 'match');
for (const f of ['cards.js', 'game.js', 'decks.js']) { fs.copyFileSync(path.join(__dirname, '..', 'js', f), path.join(dest, f)); console.log('copié :', f); }
