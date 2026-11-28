// Données des cartes de Poule Party. Aucune logique ici : tout se règle dans CONFIG, DEFS et DECK.
(function (root) {
  const CONFIG = {
    WIN: 20,        // nuggets pour gagner
    HAND: 5,        // taille de la main
    SLOTS: 4,       // emplacements d'évolution par joueur
    GOLD_MULT: 3,   // une Poule en Or rapporte 3 fois une Poule classique
  };

  // kind : egg, chick, hen, infiltre (se pose sur un Oeuf, compte comme Poule),
  //        factory, instant (jouée directement), ble (action en plus du tour)
  const DEFS = {
    oeuf:            { name: 'Oeuf',            kind: 'egg',      gold: false, text: "Se pose sur un emplacement vide. Début de l'évolution." },
    oeuf_or:         { name: 'Oeuf en Or',      kind: 'egg',      gold: true,  text: "Début de la suite d'or. Oeuf, Poussin et Poule en Or posés ensemble : la Poule rapporte 3 fois plus." },
    poussin:         { name: 'Poussin',         kind: 'chick',    gold: false, text: "Se pose sur un Oeuf. Sur un Oeuf en Or, il brise la suite d'or." },
    poussin_or:      { name: 'Poussin en Or',   kind: 'chick',    gold: true,  text: "Se pose sur un Oeuf en Or pour continuer la suite d'or." },
    poussin_cuistot: { name: 'Poussin Cuistot', kind: 'chick',    gold: false, onPlay: 1, text: "Poussin : +1 nugget immédiat quand tu le poses sur un Oeuf." },
    pouss_infiltre:  { name: "Pouss'infiltré",  kind: 'infiltre', gold: false, text: "Poussin déguisé en Poule : se pose directement sur un Oeuf et compte comme une Poule (à cuire en usine)." },
    poule:           { name: 'Poule',           kind: 'hen',      gold: false, text: "Se pose sur un Poussin. À cuire en usine pour gagner des nuggets." },
    poule_rousse:    { name: 'Poule Rousse',    kind: 'hen',      gold: false, text: "Poule classique, look spécial." },
    poule_or:        { name: 'Poule en Or',     kind: 'hen',      gold: true,  text: "Ne se pose que sur une suite d'or complète (Oeuf et Poussin en Or). Rapporte 3 fois une Poule classique." },
    poule_espion:    { name: "Poul'espion",     kind: 'hen',      gold: false, spy: true, text: "Poule : quand tu la poses, tu vois la main de l'adversaire." },
    poule_epique:    { name: "Poul'épique",     kind: 'hen',      gold: false, epic: true, text: "Compte comme une Poule en Or si l'Oeuf du dessous est en Or (même si la suite est brisée). Sinon, Poule classique." },
    usine:           { name: 'Usine',           kind: 'factory',  value: 1, text: "Se pose sur ton emplacement d'usine. Chaque Poule cuite rapporte 1 nugget." },
    usine_rouge:     { name: 'Usine Rouge',     kind: 'factory',  value: 2, text: "Se pose sur ton emplacement d'usine. Chaque Poule cuite rapporte 2 nuggets." },
    nugget:          { name: 'Nugget',          kind: 'instant',  value: 1, text: "Jouée directement : +1 nugget." },
    boite:           { name: 'Boîte de Nuggets',kind: 'instant',  value: 5, text: "Jouée directement : +5 nuggets." },
    ble:             { name: 'Blé',             kind: 'ble',      text: "En plus de ton action : tu peux poser une Poule de plus sur un Poussin ce tour-ci." },
  };

  // Composition du paquet (valeurs de départ à ajuster).
  const DECK = {
    oeuf: 10, oeuf_or: 2,
    poussin: 6, poussin_or: 2, poussin_cuistot: 2, pouss_infiltre: 2,
    poule: 4, poule_rousse: 2, poule_or: 2, poule_espion: 2, poule_epique: 1,
    usine: 2, usine_rouge: 1,
    nugget: 3, boite: 1,
    ble: 3,
  };

  const api = { CONFIG, DEFS, DECK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PPCards = api;
})(typeof window !== 'undefined' ? window : globalThis);
