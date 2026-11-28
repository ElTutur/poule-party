// Données des cartes de Poule Party. Aucune logique ici : tout se règle dans CONFIG, DEFS et DECK.
(function (root) {
  const CONFIG = {
    WIN: 20,        // nuggets pour gagner
    HAND: 5,        // taille de la main
    SLOTS: 4,       // emplacements d'évolution par joueur
    GOLD_MULT: 3,   // bonus par défaut d'une série sans bonus propre
    SERIES: { or: { name: 'Or', mult: 3 } }, // séries de cartes : une suite complète d'une série multiplie la Poule
  };

  // kind : egg, chick, hen, infiltre (se pose sur un Oeuf, compte comme Poule),
  //        factory, instant (jouée directement), ble (action en plus du tour)
  const DEFS = {
    oeuf:            { name: 'Oeuf',            kind: 'egg',      text: "Se pose sur un emplacement vide. C'est le début d'une évolution : Oeuf, puis Poussin, puis Poule." },
    oeuf_or:         { name: 'Oeuf en Or',      kind: 'egg',      series: 'or', text: "Oeuf doré, se pose sur un emplacement vide. Avec un Poussin en Or puis une Poule en Or, la Poule cuite rapporte 3 fois plus." },
    poussin:         { name: 'Poussin',         kind: 'chick',    text: "Se pose sur un Oeuf, classique ou en Or. Sur un Oeuf en Or, il brise la suite d'or." },
    poussin_or:      { name: 'Poussin en Or',   kind: 'chick',    series: 'or', text: "Se pose sur n'importe quel Oeuf. Sur un Oeuf en Or, il garde la suite d'or ; sinon il compte comme un Poussin classique." },
    poussin_cuistot: { name: 'Poussin Cuistot', kind: 'chick',    onPlay: 1, text: "Poussin classique qui rapporte +1 nugget tout de suite quand tu le poses sur un Oeuf." },
    pouss_infiltre:  { name: "Pouss'infiltré",  kind: 'infiltre', text: "Poussin déguisé en Poule : se pose directement sur un Oeuf et compte comme une Poule. Il se cuit en usine sans passer par un Poussin." },
    poule:           { name: 'Poule',           kind: 'hen',      text: "Se pose sur un Poussin. Une fois cuite dans une usine, elle rapporte des nuggets." },
    poule_rousse:    { name: 'Poule Rousse',    kind: 'hen',      text: "Poule classique avec une autre couleur : elle fait exactement la même chose qu'une Poule." },
    poule_or:        { name: 'Poule en Or',     kind: 'hen',      series: 'or', text: "Se pose sur n'importe quel Poussin. Cuite, elle rapporte 3 fois plus seulement si l'Oeuf, le Poussin et la Poule sont tous en Or ; sinon c'est une Poule classique." },
    poule_espion:    { name: "Poul'espion",     kind: 'hen',      spy: true, text: "Poule classique. Quand tu la poses, tu vois la main de ton adversaire." },
    poule_epique:    { name: "Poul'épique",     kind: 'hen',      epic: true, text: "Compte comme une Poule en Or si l'Oeuf du dessous est en Or, même si la suite est brisée. Sinon, c'est une Poule classique." },
    usine:           { name: 'Usine',           kind: 'factory',  value: 1, text: "Se pose sur ton emplacement d'usine. Elle permet de cuire tes Poules : chacune rapporte 1 nugget." },
    usine_rouge:     { name: 'Usine Rouge',     kind: 'factory',  value: 2, text: "Se pose sur ton emplacement d'usine. Chaque Poule cuite rapporte 2 nuggets. Une seule par deck." },
    nugget:          { name: 'Nugget',          kind: 'instant',  value: 1, text: "Action immédiate : tu gagnes +1 nugget." },
    boite:           { name: 'Boîte de Nuggets',kind: 'instant',  value: 5, text: "Action immédiate : tu gagnes +5 nuggets." },
    ble:             { name: 'Blé',             kind: 'ble',      text: "Bonus : en plus de ton action, tu peux poser une Poule de plus ce tour-ci. Jouable seulement avec une Poule en main et un Poussin libre." },
  };

  // Composition du paquet (valeurs de départ à ajuster).
  const DECK = {
    oeuf: 11, oeuf_or: 2,
    poussin: 7, poussin_or: 2, poussin_cuistot: 2, pouss_infiltre: 2,
    poule: 5, poule_rousse: 2, poule_or: 2, poule_espion: 2, poule_epique: 1,
    usine: 2, usine_rouge: 1,
    nugget: 2, boite: 1,
    ble: 1,
  };

  const api = { CONFIG, DEFS, DECK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PPCards = api;
})(typeof window !== 'undefined' ? window : globalThis);
