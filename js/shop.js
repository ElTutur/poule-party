// Boutique : cartes du jour, carte spéciale de la semaine, offres (promos, lots, événements). Tout se paie en nuggets 🍗 ; les articles rares demandent aussi des plumes d'or 🪶.
(function () {
  const S = window.PPSupa, D = window.PPDecks;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const imgOf = (c) => c.image || `assets/cards/${c.id}.png`;
  const tagOf = (r) => (r ? `<span class="tag rar-${esc(r)}">${esc(D.RARITY_LABEL[r] || r)}</span>` : '');

  function left(iso, now) {
    const ms = new Date(iso).getTime() - now; if (!(ms > 0)) return 'terminé';
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
    return h >= 48 ? `${Math.floor(h / 24)} jours` : h >= 1 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
  }
  function mount(root, { me, onBack, onChanged, onBoosters }) {
    const packImg = (id) => `<img class="pack" src="${esc((st.packs && st.packs[id]) || `assets/boosters/${id}.png`)}" alt="" onerror="this.outerHTML='<div class=&quot;gift&quot;>🎁</div>'">`;
    const st = { d: null, cards: {}, packs: {}, msg: '', ok: true, confirm: null, busy: false, skew: 0 };
    const say = (m, ok = true) => { st.msg = m; st.ok = ok; };
    async function load() {
      const [r, c, co] = await Promise.all([S.callMatch({ op: 'shop_list' }), S.client.from('cards').select('id, name, image, rarity, text'), S.client.from('collections').select('id, image')]);
      st.packs = Object.fromEntries(((co && co.data) || []).filter((x) => x.image).map((x) => [x.id, x.image]));
      if (!r.ok) say(r.error || 'Boutique indisponible.', false); else { st.d = r; st.skew = new Date(r.now).getTime() - Date.now(); }
      st.cards = Object.fromEntries(((c && c.data) || []).map((x) => [x.id, x])); render();
    }
    const nowMs = () => Date.now() + st.skew;
    function tile(o) {
      const c = st.cards[o.card_id]; const used = o.limit != null && o.bought >= o.limit; const pl = o.price_plumes | 0; const can = !used && st.d.nuggets >= o.price && (st.d.plumes | 0) >= pl;
      const promo = o.original_price && o.original_price > o.price;
      const pic = o.kind === 'card' && c ? `<img src="${esc(imgOf(c))}" alt="${esc(c.name)}">` : o.kind === 'booster' ? packImg(o.collection_id) : `<div class="gift">🎁</div>`;
      const boosterNote = o.kind === 'booster' ? `<p class="note">${o.cards_per_pack} cartes par booster · tu en as <b>${o.have | 0}</b></p>` : '';
      const contents = o.kind === 'bundle' ? `<p class="note">${Object.entries(o.bundle.cards || {}).map(([id, n]) => `${n} × ${esc((st.cards[id] || { name: id }).name)}`).concat(o.bundle.boosters ? [`${o.bundle.boosters} booster${o.bundle.boosters > 1 ? 's' : ''} offert${o.bundle.boosters > 1 ? 's' : ''}`] : []).join(', ')}</p>` : (c && c.text ? `<p class="note">${esc(c.text)}</p>` : '');
      const label = st.confirm === o.key ? 'Confirmer ?' : used ? 'Déjà acheté' : `${promo ? `<s>${o.original_price}</s> ` : ''}${[o.price > 0 || !pl ? `${o.price} 🍗` : '', pl ? `${pl} 🪶` : ''].filter(Boolean).join(' + ')}`;
      return `<div class="offer ${promo ? 'promo' : ''}">${promo ? `<span class="badge">-${Math.round((100 * (o.original_price - o.price)) / o.original_price)}%</span>` : ''}${pic}
        <div class="odesc"><b>${esc(o.title)}</b> ${tagOf(o.rarity)}${o.description ? `<p class="note">${esc(o.description)}</p>` : ''}${boosterNote}${contents}
        ${o.limit != null ? `<p class="note">${o.bought} / ${o.limit} acheté${o.limit > 1 ? 's' : ''}${o.ends_at ? ` · encore ${left(o.ends_at, nowMs())}` : ''}</p>` : (o.ends_at ? `<p class="note">Encore ${left(o.ends_at, nowMs())}</p>` : '')}
        <button class="${st.confirm === o.key ? 'big' : ''}" data-buy="${esc(o.key)}" ${used || !can || st.busy ? 'disabled' : ''}>${label}</button>${!used && !can ? `<p class="note err">${st.d.nuggets < o.price ? 'Pas assez de nuggets.' : "Pas assez de plumes d'or."}</p>` : ''}</div></div>`;
    }
    function render() {
      const d = st.d;
      if (!d) { root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Boutique</h1><p class="${st.ok ? 'note' : 'err'}">${esc(st.msg || 'Chargement…')}</p></div>`; return; }
      const sec = (title, sub, list) => (list.length ? `<h2>${title}</h2>${sub ? `<p class="note">${sub}</p>` : ''}<div class="offers">${list.map(tile).join('')}</div>` : '');
      root.innerHTML = `<div class="page wide"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Boutique</h1>
        <div class="panel row2"><span>🍗 <b>${d.nuggets}</b> · 🪶 <b>${d.plumes | 0}</b></span><button data-a="boosters">Mes boosters${d.boosters.reduce((s, b) => s + (b.have | 0), 0) ? ` (${d.boosters.reduce((s, b) => s + (b.have | 0), 0)})` : ''}</button></div>
        <p class="${st.ok ? 'okmsg' : 'err'}">${esc(st.msg)}</p>
        ${sec('Boosters', 'Achète-les ici, ouvre-les depuis ta collection.', d.boosters)}
        ${sec('Offres spéciales', 'Promotions, lots et cartes d\'événement : pour une durée limitée.', d.offers)}
        ${sec('Cartes du jour', `Nouvelle sélection dans ${left(d.daily.ends_at, nowMs())}.`, d.daily.offers)}
        ${sec('Carte spéciale de la semaine', `Renouvelée dans ${left(d.weekly.ends_at, nowMs())}.`, d.weekly.offers)}
        ${!d.boosters.length && !d.offers.length && !d.daily.offers.length && !d.weekly.offers.length ? '<p class="note panel">La boutique est vide pour le moment.</p>' : ''}</div>`;
    }
    root.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
      if (d.a === 'back') return onBack();
      if (d.a === 'boosters') return onBoosters();
      if (d.buy) {
        if (st.confirm !== d.buy) { st.confirm = d.buy; st.msg = ''; return render(); }
        st.confirm = null; st.busy = true; render();
        const r = await S.callMatch({ op: 'shop_buy', key: d.buy }); st.busy = false;
        if (!r.ok) say(r.error || 'Achat impossible.', false);
        else { const o = [...st.d.boosters, ...st.d.offers, ...st.d.daily.offers, ...st.d.weekly.offers].find((x) => x.key === d.buy); say(`Acheté : ${o ? o.title : 'offre'} !${r.gave && r.gave.boosters ? ` ${r.gave.boosters} booster(s) ajouté(s) à tes boosters : ouvre-les depuis ta collection.` : ''}`); onChanged && onChanged(); }
        return load();
      }
    };
    load();
    return { destroy() { root.onclick = null; } };
  }
  window.PPShop = { mount };
})();
