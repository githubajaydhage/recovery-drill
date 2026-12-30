const $ = id => document.getElementById(id), el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n; };
const drills = await (await fetch('drills.json')).json(), now = drills.at(-1);
const time = s => s < 90 ? `${Math.round(s)} seconds` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
const day = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), n = x => x.toLocaleString('en');
$('title').textContent = `The whole cluster was destroyed. ${time(now.disaster.seconds)} later the shop took orders again.`;
function card(title, d, note) {
  const bar = el('div', 'bar'), list = el('ul', 'steps'); let before = 0; bar.setAttribute('aria-hidden', 'true');
  for (const s of d.steps) { const i = el('i'); i.style.setProperty('--s', s.seconds); i.style.setProperty('--b', before); before += s.seconds; bar.append(i); list.append(el('li', '', `${s.name}: ${s.seconds} s`)); }
  const fact = (big, text) => el('div', '', el('b', '', big), el('p', '', text));
  const c = el('section', 'plate drill', el('h2', '', title, el('b', '', time(d.seconds))), bar, list, el('div', 'facts', fact(n(d.lost), `of ${n(d.orders - d.after)} confirmed orders lost`), fact(`${d.dataAge} s`, `of data missing, ${now.limit.dataAge} s allowed`), fact(time(now.limit.seconds), 'is the limit. A drill that takes longer fails.')));
  if (note) c.append(el('p', '', note)); c.style.setProperty('--t', `${8 / d.seconds}s`); return c;
}
$('drills').append(card('The cluster is gone, disks included', now.disaster), card('Somebody deletes all orders', now.mistake, `The database went back to the moment before the mistake. ${n(now.mistake.after)} orders that came in after it, before anyone noticed, have to be entered again.`));
$('play').onclick = () => { for (const c of document.querySelectorAll('.drill')) { c.classList.remove('play'); void c.offsetWidth; c.classList.add('play'); } };
$('when').textContent = `Last drill: ${day(now.at)}`;
$('past').querySelector('tbody').append(...drills.slice(-8).reverse().map(d => el('tr', '', el('td', '', day(d.at)), el('td', '', `${time(d.disaster.seconds)}, ${n(d.disaster.lost)} lost`), el('td', '', `${time(d.mistake.seconds)}, ${n(d.mistake.lost)} lost`))));
$('made').textContent = `Kubernetes ${now.kubernetes}, Postgres ${now.postgres}. The numbers come straight from the drill, good or bad.`;
