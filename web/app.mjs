import { choose, scene } from './scene.mjs';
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
// The last drill as a picture
const kept = now.disaster.orders, view = scene($('scene'), 'Customers order in a shop. The shop writes to a database, and every change also goes to a vault outside of the cluster.', (m, narrow) => {
  m.size(...(narrow ? [360, 470] : [860, 250]));
  const w = narrow ? { people: [180, 26], cluster: m.box(12, 62, 336, 266, 'Cluster'), shop: m.box(34, 104, 292, 84, 'Shop', 'open'), db: m.box(34, 224, 292, 84, 'Database', `${n(kept)} orders`), vault: m.box(34, 376, 292, 78, 'Vault', 'outside of the cluster'), clock: m.text(210, 90, '', 'big') } : { people: [44, 130], cluster: m.box(120, 12, 480, 226, 'Cluster'), shop: m.box(146, 86, 170, 100, 'Shop', 'open'), db: m.box(390, 86, 180, 100, 'Database', `${n(kept)} orders`), vault: m.box(676, 86, 170, 100, 'Vault', 'outside'), clock: m.text(390, 56, '', 'big') };
  m.icon('person', ...w.people, 34); m.text(w.people[0] + (narrow ? 24 : -34), w.people[1] + (narrow ? 6 : 38), 'Customers', 'small'); return w;
});
const order = (p, w, cls = 'ok') => p.fly([w.people, w.shop.at, w.db.at, w.vault.at], cls), sell = async (p, w, ms) => { const stop = p.stream(330, () => order(p, w)); await p.wait(ms); stop(); };
async function back(p, w, d, each) {
  let sum = 0; for (const [i, s] of d.steps.entries()) { p.say(`${s.name} …`); const ms = Math.max(900, s.seconds / d.seconds * 9000); await Promise.all([p.count(sum, sum + s.seconds, ms, x => { w.clock.textContent = `${Math.round(x)} s`; }), each(i, ms)]); sum += s.seconds; }
}
const STORIES = [
  ['Destroy the cluster', async (p, w) => { const d = now.disaster; p.say('Customers order. Every change also goes to the vault, outside of the cluster.'); await sell(p, w, 2200);
    p.say('Now the whole cluster is destroyed, disks included.'); w.cluster.state('bad'); await p.wait(500); for (const b of [w.cluster, w.shop, w.db]) b.state('gone'); w.shop.sub('gone'); w.db.sub('gone'); await p.fly([w.people, w.shop.at], 'bad');
    await back(p, w, d, async (i, ms) => { const copy = () => p.fly([w.vault.at, w.db.at], 'large', Math.max(700, ms - 100)); if (i === 0) { await p.wait(ms - 50); w.cluster.state('on'); } if (i === 1) { await p.wait(ms - 50); w.db.state(''); w.db.sub('empty'); } if (i === 2) { await copy(); w.db.sub('from the backup'); } if (i === 3) { for (let k = 0; k < 5; k++) { p.fly([w.vault.at, w.db.at], '', 500).catch(() => {}); await p.wait(ms / 6); } } });
    w.db.state('on'); w.db.sub(`${n(kept - d.lost)} orders`); w.shop.state('on'); w.shop.sub('open'); await sell(p, w, 1800); p.say(`${time(d.seconds)} after the end, the shop takes orders again. ${n(d.lost)} of ${n(kept)} confirmed orders are lost.`); }],
  ['Delete all orders by mistake', async (p, w) => { const d = now.mistake; await sell(p, w, 1500); p.say('Somebody runs the wrong command, and the list of orders is empty.'); w.db.state('bad'); await p.count(d.orders - d.after, 0, 900, x => w.db.sub(`${n(Math.round(x))} orders`)); await p.wait(900);
    await back(p, w, d, async (i, ms) => { if (i === 0) { w.shop.state('gone'); w.shop.sub('waits'); w.db.sub('stopped'); await p.wait(ms - 50); } if (i === 1) { await p.fly([w.vault.at, w.db.at], 'large', Math.max(700, ms - 100)); w.db.sub('from the backup'); } if (i === 2) for (let k = 0; k < 5; k++) { p.fly([w.vault.at, w.db.at], '', 500).catch(() => {}); await p.wait(ms / 6); } });
    w.db.state('on'); w.db.sub(`${n(d.orders - d.after - d.lost)} orders`); w.shop.state('on'); w.shop.sub('open'); await sell(p, w, 1500); p.say(`The database is back at the moment before the mistake, ${time(d.seconds)} later. ${n(d.after)} orders that came in after it have to be entered again.`); }]];
choose($('plays'), STORIES.map(s => s[0]), i => { const c = document.querySelectorAll('.drill')[i]; c.classList.remove('play'); void c.offsetWidth; c.classList.add('play'); view.run(STORIES[i][1]); });
view.note.textContent = 'This is the shop before the drill. The times and orders are those of the last real one.';
$('when').textContent = `Last drill: ${day(now.at)}`;
$('past').querySelector('tbody').append(...drills.slice(-8).reverse().map(d => el('tr', '', el('td', '', day(d.at)), el('td', '', `${time(d.disaster.seconds)}, ${n(d.disaster.lost)} lost`), el('td', '', `${time(d.mistake.seconds)}, ${n(d.mistake.lost)} lost`))));
$('made').textContent = `Kubernetes ${now.kubernetes}, Postgres ${now.postgres}. The numbers come straight from the drill, good or bad.`;
