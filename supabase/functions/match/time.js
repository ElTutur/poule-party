// Jours et semaines à l'heure de Paris (boutique du jour, plafonds journaliers). Sans dépendance : testé avec node.
(function (root) {
  const TZ = 'Europe/Paris';
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const parts = (d) => { const o = {}; fmt.formatToParts(d).forEach((p) => { if (p.type !== 'literal') o[p.type] = +p.value; }); return o; };
  const pad = (n) => String(n).padStart(2, '0');
  // décalage de Paris par rapport à UTC à cet instant, en millisecondes (3 600 000 l'hiver, 7 200 000 l'été)
  const offsetMs = (d) => { const p = parts(d); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000; };
  const day = (d) => { const p = parts(d || new Date()); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; };
  const addDays = (ymd, n) => { const [y, m, dd] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  // l'instant où le jour `ymd` commence à Paris (minuit local)
  function startOfDay(ymd) {
    const [y, m, dd] = ymd.split('-').map(Number); const guess = Date.UTC(y, m - 1, dd);
    let t = guess - offsetMs(new Date(guess)); t = guess - offsetMs(new Date(t)); return new Date(t);
  }
  const nextMidnight = (d) => startOfDay(addDays(day(d), 1)).toISOString();
  // semaine du lundi 00:00 (Paris) au lundi suivant : key = date du lundi
  function week(d) {
    const ymd = day(d); const [y, m, dd] = ymd.split('-').map(Number);
    const dow = (new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7; const start = addDays(ymd, -dow);
    return { key: start, end: startOfDay(addDays(start, 7)).toISOString() };
  }
  const api = { TZ, day, addDays, startOfDay, nextMidnight, week };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PPTime = api;
})(typeof window !== 'undefined' ? window : globalThis);
