// Écran « Collection et boosters » : construire son deck, voir ses cartes, recycler les doubles, ouvrir des boosters.
(function () {
  const S = window.PPSupa, D = window.PPDecks;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const imgOf = (c) => c.image || `assets/cards/${c.id}.png`;
  const KIND_ORDER = { egg: 0, chick: 1, infiltre: 2, hen: 3, factory: 4, instant: 5, ble: 6 };
  const RAR_ORDER = { classique: 0, rare: 1, or: 2, speciale: 3, nugget: 4 };
  const tagOf = (r) => `<span class="tag rar-${esc(r)}">${esc(D.RARITY_LABEL[r] || r)}</span>`;

  function mount(root, { me, onBack, onChanged, tab }) {
    const st = { slot: 1, drafts: {}, get draft() { return this.drafts[this.slot] || (this.drafts[this.slot] = {}); }, set draft(v) { this.drafts[this.slot] = v; }, tab: tab || 'deck', colF: 'all', rarF: 'all', catF: 'all', serF: 'all', sortBy: 'rarity', sel: null, data: null, msg: '', ok: true, busy: false, reveal: null };
    const say = (m, ok = true) => { st.msg = m; st.ok = ok; };
    const cardsMap = () => Object.fromEntries(st.data.cards.map((c) => [c.id, c]));
    const baseCopies = () => { const base = st.data.collections.find((c) => c.is_base); const o = {}; st.data.links.filter((l) => base && l.collection_id === base.id).forEach((l) => { o[l.card_id] = l.copies; }); return o; };
    const sameDeck = (a, b) => { const k = new Set([...Object.keys(a), ...Object.keys(b)]); for (const i of k) if ((a[i] || 0) !== (b[i] || 0)) return false; return true; };

    async function load(keepDraft) {
      try { st.data = await S.loadCollection(me.id); } catch (e) { say('Chargement impossible : ' + e.message, false); st.data = st.data || null; }
      if (st.data) {
        if (!keepDraft) { st.drafts = {}; st.data.decks.forEach((d) => { st.drafts[d.slot] = Object.assign({}, d.cards); }); if (!st.touched) st.slot = st.data.active; }
        else st.data.decks.forEach((d) => { if (!st.drafts[d.slot]) st.drafts[d.slot] = Object.assign({}, d.cards); });
      }
      render();
    }
    const sorted = (list, map) => list.slice().sort((a, b) => (KIND_ORDER[map[a.id].kind] - KIND_ORDER[map[b.id].kind]) || (RAR_ORDER[map[a.id].rarity] - RAR_ORDER[map[b.id].rarity]) || a.name.localeCompare(b.name));

    function header() {
      const p = st.data.profile || {};
      return `<div class="panel row2"><span>🪙 <b>${p.nuggets || 0}</b> nuggets</span><span>🎁 <b>${p.free_boosters || 0}</b> booster${(p.free_boosters || 0) > 1 ? 's' : ''} offert${(p.free_boosters || 0) > 1 ? 's' : ''}</span></div>`;
    }
    function deckTab() {
      const map = cardsMap(), r = st.data.deckRules, owned = st.data.owned;
      const res = D.validateDeck(st.draft, map, owned, r), k = D.countDeck(st.draft, map);
      const chk = (ok, label) => `<li class="${ok ? 'good' : 'bad'}">${ok ? '✔' : '✖'} ${label}</li>`;
      const list = sorted(st.data.cards.filter((c) => (owned[c.id] || 0) > 0), map).map((c) => {
        const n = st.draft[c.id] || 0, have = owned[c.id] || 0, max = c.max_per_deck;
        return `<div class="crow"><img src="${esc(imgOf(c))}" alt=""><div class="cname"><b>${esc(c.name)}</b> ${tagOf(c.rarity)}${c.suspended ? ' <span class="tag red">suspendue</span>' : ''}<br><span class="note">${esc(c.text || '')}</span><br><span class="note">${esc(D.CATEGORY_LABEL[D.categoryOf(c.kind)] || '')}${c.series ? ' · série ' + esc(((st.data.series || []).find((x) => x.id === c.series) || {}).name || c.series) : ''} · possédées : ${have}${max != null ? ` · max ${max} par deck` : ''}</span></div>
          <div class="step"><button data-dec="${esc(c.id)}" ${n <= 0 ? 'disabled' : ''}>−</button><b>${n}</b><button data-inc="${esc(c.id)}" ${n >= have || (max != null && n >= max) ? 'disabled' : ''}>+</button></div></div>`;
      }).join('');
      const saved = st.data.decks.find((d) => d.slot === st.slot), active = st.data.active, isActive = st.slot === active;
      const hardErr = res.errors.some((e) => /maximum par deck|Tu n'as que|Carte inconnue|Quantité/.test(e));
      const changed = !sameDeck(st.draft, saved.cards); const savedRes = D.validateDeck(saved.cards, map, owned, r);
      const bar = `<div class="chips decks">${st.data.decks.map((d) => `<button class="chip${d.slot === st.slot ? ' on' : ''}" data-slot="${d.slot}">${d.slot === st.data.active ? '⭐ ' : ''}${esc(d.name)}</button>`).join('')}</div>
        <div class="sortrow"><label for="dname">Nom</label><input id="dname" maxlength="20" value="${esc(saved.name)}"><button data-a="rename" ${st.busy ? 'disabled' : ''}>Renommer</button></div>`;
      return `${bar}<div class="panel"><h2>Deck : ${k.total}/${r.SIZE} cartes</h2>
        <ul class="checks">${chk(k.total === r.SIZE, `${k.total}/${r.SIZE} cartes`)}${Object.keys(r.MIN).map((kd) => chk(k.kinds[kd] >= r.MIN[kd], `${D.KIND_LABEL[kd]} : ${k.kinds[kd]} (minimum ${r.MIN[kd]})`)).join('')}
        ${chk(k.gray >= r.MIN_GRAY_FACTORY, `usines grises : ${k.gray} (minimum ${r.MIN_GRAY_FACTORY})`)}
        ${Object.keys(r.OBJECT_CAPS).filter((rar) => (res.objRar[rar] || 0) > 0 || rar === 'classique' || rar === 'rare').map((rar) => chk((res.objRar[rar] || 0) <= r.OBJECT_CAPS[rar], `objets ${(D.RARITY_LABEL[rar] || rar).toLowerCase()}s : ${res.objRar[rar] || 0} (maximum ${r.OBJECT_CAPS[rar]})`)).join('')}
        ${Object.keys(r.CAPS).map((rar) => chk((k.rar[rar] || 0) <= r.CAPS[rar], `${D.RARITY_LABEL[rar]} : ${k.rar[rar] || 0} (maximum ${r.CAPS[rar]})`)).join('')}</ul>
        ${res.errors.filter((e) => /maximum par deck|Tu n'as que|Carte inconnue|Quantité/.test(e)).map((e) => `<p class="err">${esc(e)}</p>`).join('')}
        <div class="row2"><button class="big" data-a="savedeck" ${(res.ok || (!isActive && !hardErr)) && changed && !st.busy ? '' : 'disabled'}>Enregistrer</button><button data-a="resetdeck" ${changed ? '' : 'disabled'}>Annuler</button></div>
        ${!isActive ? `<button class="big wide" data-a="equip" ${savedRes.ok && !changed && !st.busy ? '' : 'disabled'}>Équiper ce deck pour jouer</button>${!savedRes.ok ? '<p class="note">Ce deck n\'est pas complet : tu peux l\'enregistrer en brouillon, mais il faudra le compléter pour l\'équiper.</p>' : changed ? '<p class="note">Enregistre d\'abord tes changements.</p>' : ''}` : (!res.ok && !changed ? '<p class="note">Ton deck équipé n\'est plus valide : corrige-le pour jouer en ligne.</p>' : '<p class="note">⭐ C\'est ton deck équipé : il sera utilisé pour tes parties.</p>')}</div>
        <p class="note">Pendant une partie, ton deck et celui de ton adversaire sont mélangés. Un recolor compte comme la carte classique qu'il remplace.</p>${list}`;
    }
    function collectionTab() {
      const map = cardsMap(), owned = st.data.owned, base = baseCopies(), econ = st.data.economy;
      const cols = st.data.collections.filter((c) => c.is_base || c.released);
      const inCol = (cid) => new Set(st.data.links.filter((l) => l.collection_id === cid && l.copies > 0).map((l) => l.card_id));
      const colSets = Object.fromEntries(cols.map((c) => [c.id, inCol(c.id)]));
      const visible = (c) => !c.suspended || (owned[c.id] || 0) > 0;
      let pool = st.data.cards.filter(visible);
      if (st.colF !== 'all' && colSets[st.colF]) pool = pool.filter((c) => colSets[st.colF].has(c.id));
      const prog = (cs) => { const arr = [...cs].filter((id) => map[id] && visible(map[id])); const got = arr.filter((id) => (owned[id] || 0) > 0).length; return { got, total: arr.length }; };
      let shown = st.rarF === 'all' ? pool : pool.filter((c) => c.rarity === st.rarF);
      if (st.catF !== 'all') shown = shown.filter((c) => D.categoryOf(c.kind) === st.catF);
      if (st.serF !== 'all') shown = shown.filter((c) => (c.series || 'none') === st.serF);
      const seriesList = st.data.series || []; const serName = (id) => ((seriesList.find((x) => x.id === id) || {}).name) || id;
      const cmp = { rarity: (a, b) => (RAR_ORDER[b.rarity] - RAR_ORDER[a.rarity]) || a.name.localeCompare(b.name), rarityAsc: (a, b) => (RAR_ORDER[a.rarity] - RAR_ORDER[b.rarity]) || a.name.localeCompare(b.name), name: (a, b) => a.name.localeCompare(b.name), qty: (a, b) => ((owned[b.id] || 0) - (owned[a.id] || 0)) || a.name.localeCompare(b.name) }[st.sortBy];
      const list = shown.slice().sort(cmp);
      const colChips = [['all', 'Toutes les cartes']].concat(cols.map((c) => [c.id, c.name]));
      const rarChips = [['all', 'Toutes']].concat(Object.keys(RAR_ORDER).map((r) => [r, D.RARITY_LABEL[r] || r]));
      const chip = (attr, val, label, on) => `<button class="chip${on ? ' on' : ''}" data-${attr}="${esc(val)}">${esc(label)}</button>`;
      const pr = st.colF !== 'all' && colSets[st.colF] ? prog(colSets[st.colF]) : prog(new Set(pool.map((c) => c.id)));
      const pct = pr.total ? Math.round((100 * pr.got) / pr.total) : 0;
      const grid = list.map((c) => {
        const n = owned[c.id] || 0;
        return n > 0
          ? `<button class="cell rar-${esc(c.rarity)}${st.sel === c.id ? ' sel' : ''}" data-sel="${esc(c.id)}" aria-label="${esc(c.name)}, ${n} exemplaire${n > 1 ? 's' : ''}"><img src="${esc(imgOf(c))}" alt=""><i class="dot"></i><b class="qty">×${n}</b></button>`
          : `<button class="cell locked rar-${esc(c.rarity)}${st.sel === c.id ? ' sel' : ''}" data-sel="${esc(c.id)}" aria-label="${esc(c.name)} (non débloquée)"><img src="${esc(imgOf(c))}" alt=""><i class="dot"></i><svg class="lock" width="34" height="34" viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><rect x="7" y="15" width="20" height="14" rx="3" fill="#fff6dc"/><path d="M11 15v-4a6 6 0 0112 0v4"/></svg></button>`;
      }).join('');
      let detail = '';
      const sc = st.sel && map[st.sel];
      if (sc) {
        const have = owned[sc.id] || 0, extra = have - (base[sc.id] || 0), val = D.recycleValue(sc.rarity, econ);
        const kd = (D.CATEGORY_LABEL[D.categoryOf(sc.kind)] || '') + (sc.series ? ` · série ${serName(sc.series)}` : '');
        detail = `<div class="panel detail"><img src="${esc(imgOf(sc))}" alt="" class="${have ? '' : 'gray'}"><div><b>${esc(sc.name)}</b> ${tagOf(sc.rarity)} <span class="note">${esc(kd)}</span><p class="desc">${esc(sc.text || 'Pas de description.')}</p>${have ? `<span class="note">${have} exemplaire${have > 1 ? 's' : ''}${extra > 0 ? ` · ${extra} en plus du deck de base` : ' · cartes du deck de base : gardées'}</span><br>${extra > 0 ? `<button data-recycle="${esc(sc.id)}" ${st.busy ? 'disabled' : ''}>Recycler 1 → +${val} 🪙</button>` : ''}` : '<span class="note">🔒 Pas encore débloquée : tu peux l\'obtenir dans les boosters.</span>'}</div></div>`;
      }
      return `<div class="panel progress"><div class="row2"><b>${st.colF === 'all' ? 'Toutes les collections' : esc((cols.find((c) => c.id === st.colF) || {}).name)}</b><span style="text-align:right"><b>${pr.got} / ${pr.total}</b> débloquées</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>
        <div class="chips">${colChips.map(([v, l]) => chip('col', v, l, st.colF === v)).join('')}</div>
        <div class="chips">${rarChips.map(([v, l]) => chip('rar', v, l, st.rarF === v)).join('')}</div>
        <div class="chips">${[['all', 'Toutes catégories']].concat(Object.entries(D.CATEGORY_LABEL)).map(([v, l]) => chip('cat', v, l, st.catF === v)).join('')}</div>
        ${seriesList.length ? `<div class="chips">${[['all', 'Toutes séries']].concat(seriesList.map((x) => [x.id, x.name]), [['none', 'Sans série']]).map(([v, l]) => chip('ser', v, l, st.serF === v)).join('')}</div>` : ''}
        <div class="sortrow"><label for="sortby">Trier par</label><select id="sortby"><option value="rarity"${st.sortBy === 'rarity' ? ' selected' : ''}>Rareté (la plus rare d'abord)</option><option value="rarityAsc"${st.sortBy === 'rarityAsc' ? ' selected' : ''}>Rareté (la plus commune d'abord)</option><option value="name"${st.sortBy === 'name' ? ' selected' : ''}>Nom</option><option value="qty"${st.sortBy === 'qty' ? ' selected' : ''}>Quantité possédée</option></select></div>
        <p class="note">Les cartes grisées avec un cadenas ne sont pas encore débloquées. Touche une carte pour voir les détails.</p>${detail}
        <div class="cgrid">${grid || '<p class="note">Aucune carte.</p>'}</div>`;
    }
    function boostersTab() {
      const p = st.data.profile || {}, econ = st.data.economy, map = cardsMap();
      const cols = st.data.collections.filter((c) => !c.is_base && c.released).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
      if (!cols.length) return '<p class="note">Aucun booster disponible pour le moment.</p>';
      return cols.map((c, i) => {
        const free = i === 0 && (p.free_boosters || 0) > 0, canBuy = c.purchasable && (p.nuggets || 0) >= econ.BOOSTER_PRICE;
        const n = st.data.links.filter((l) => l.collection_id === c.id && l.copies > 0 && map[l.card_id]).length;
        return `<div class="panel"><h2>${esc(c.name)} ${i === 0 ? '<span class="tag green">la plus récente</span>' : ''}</h2><p class="note">${esc(c.description)}<br>${c.cards_per_pack} cartes par booster · ${n} cartes possibles · la dernière peut être spéciale</p>
          <button class="big" data-open="${esc(c.id)}" ${st.busy || !(free || canBuy) ? 'disabled' : ''}>${free ? 'Ouvrir un booster offert 🎁' : c.purchasable ? `Ouvrir (${econ.BOOSTER_PRICE} 🪙)` : 'Plus en vente'}</button>
          ${!free && c.purchasable && !canBuy ? `<p class="note">Il te manque ${econ.BOOSTER_PRICE - (p.nuggets || 0)} nuggets. Gagne-les en jouant en ligne (plafond ${econ.DAILY_CAP} par jour) ou recycle des doubles.</p>` : ''}</div>`;
      }).join('');
    }
    function revealModal() {
      if (!st.reveal) return '';
      const map = cardsMap();
      return `<div class="overlay"><div class="modal"><h2>🎉 Ton booster !</h2><div class="row big">${st.reveal.map((id) => { const c = map[id] || { id, name: id, rarity: 'classique' };
        return `<figure><img src="${esc(imgOf(c))}" alt="${esc(c.name)}"><figcaption>${esc(c.name)}<br>${tagOf(c.rarity)}</figcaption></figure>`; }).join('')}</div>
        <button class="big" data-a="closereveal">Super !</button></div></div>`;
    }
    function render() {
      if (!st.data) { root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Collection</h1><p class="${st.ok ? 'note' : 'err'}">${esc(st.msg || 'Chargement…')}</p></div>`; return; }
      const T = { deck: 'Mon deck', collection: 'Mes cartes', boosters: 'Boosters' };
      root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Collection</h1>${header()}
        <div class="tabs">${Object.entries(T).map(([k, n]) => `<button data-tab="${k}" class="${st.tab === k ? 'active' : ''}">${n}</button>`).join('')}</div>
        <p class="${st.ok ? 'okmsg' : 'err'}">${esc(st.msg)}</p>${{ deck: deckTab, collection: collectionTab, boosters: boostersTab }[st.tab]()}</div>${revealModal()}`;
    }
    async function act(fn) {
      st.busy = true; render();
      try { return await fn(); } finally { st.busy = false; }
    }

    root.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
      if (d.a === 'back') return onBack();
      if (d.tab) { st.tab = d.tab; st.msg = ''; return render(); }
      if (d.slot) { st.slot = +d.slot; st.touched = true; st.msg = ''; return render(); }
      if (d.col) { st.colF = d.col; return render(); }
      if (d.rar) { st.rarF = d.rar; return render(); }
      if (d.cat) { st.catF = d.cat; return render(); }
      if (d.ser) { st.serF = d.ser; return render(); }
      if (d.sel) { st.sel = st.sel === d.sel ? null : d.sel; return render(); }
      if (d.inc) { st.draft[d.inc] = (st.draft[d.inc] || 0) + 1; st.msg = ''; return render(); }
      if (d.dec) { st.draft[d.dec] = Math.max(0, (st.draft[d.dec] || 0) - 1); if (!st.draft[d.dec]) delete st.draft[d.dec]; st.msg = ''; return render(); }
      if (d.a === 'resetdeck') { st.draft = Object.assign({}, st.data.decks.find((x) => x.slot === st.slot).cards); st.msg = ''; return render(); }
      if (d.a === 'closereveal') { st.reveal = null; return render(); }
      if (d.a === 'rename') {
        const nm = (root.querySelector('#dname') || {}).value;
        const r = await act(() => S.callMatch({ op: 'rename_deck', slot: st.slot, name: nm }));
        if (!r || !r.ok) say((r && r.error) || 'Renommage impossible.', false); else say('Deck renommé.');
        return load(true);
      }
      if (d.a === 'equip') {
        const r = await act(() => S.callMatch({ op: 'equip_deck', slot: st.slot }));
        if (!r || !r.ok) say((r && r.error) || 'Impossible d\'équiper ce deck.', false); else say('Deck équipé.');
        return load(true);
      }
      if (d.a === 'savedeck') {
        const r = await act(() => S.callMatch({ op: 'save_deck', slot: st.slot, cards: st.draft }));
        if (!r || !r.ok) say((r && r.error) || 'Enregistrement impossible.', false); else say(r.valid === false ? 'Brouillon enregistré (deck incomplet).' : 'Deck enregistré.');
        return load(true);
      }
      if (d.recycle) {
        const r = await act(() => S.callMatch({ op: 'recycle', card_id: d.recycle, qty: 1 }));
        if (!r || !r.ok) say((r && r.error) || 'Recyclage impossible.', false); else { say(`+${r.gain} nuggets.`); onChanged && onChanged(); }
        return load();
      }
      if (d.open) {
        const r = await act(() => S.callMatch({ op: 'open_booster', collection_id: d.open }));
        if (!r || !r.ok) say((r && r.error) || 'Ouverture impossible.', false); else { st.reveal = r.cards; say(''); onChanged && onChanged(); }
        return load();
      }
    };
    root.onchange = (e) => { if (e.target.id === 'sortby') { st.sortBy = e.target.value; render(); } };
    root.onsubmit = null;
    load();
    return { destroy() { root.onclick = null; root.onchange = null; } };
  }
  window.PPCollection = { mount };
})();
