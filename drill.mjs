// Two disasters on a real cluster, with customers ordering all the time. Measures how long the way back takes and what is lost.
// Usage: node drill.mjs (needs docker, kind and kubectl). It only touches a kind cluster and containers that it creates itself.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const IMAGE = 'postgres:18', LIMIT = { seconds: 300, dataAge: 5 }, password = randomBytes(12).toString('hex');
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e9 }).trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, seconds = 120) => { const end = Date.now() + seconds * 1000; for (;;) { try { const v = f(); if (v) return v; } catch (e) { if (Date.now() > end) throw e; } if (Date.now() > end) throw new Error('waited too long: ' + what); await sleep(200); } };
const kubectl = (...args) => run('kubectl', '--context', 'kind-drill', ...args);
const sql = q => kubectl('exec', 'db-0', '--', 'psql', '-U', 'postgres', '-AtXc', q);
const vault = script => run('docker', 'exec', 'vault', 'bash', '-ec', script);
const address = () => run('docker', 'inspect', '-f', '{{.NetworkSettings.Networks.kind.IPAddress}}', 'drill-control-plane');
const outside = (name, ...command) => run('docker', 'run', '-d', '--name', name, '--network', 'kind', '-e', 'PGPASSWORD=' + password, '-e', 'PGUSER=postgres', '-e', 'PGPORT=30432', '-e', 'PGHOST=' + address(), IMAGE, ...command);
const remove = (...names) => run('docker', 'rm', '-f', ...names);
const say = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);

function watch() { // a stopwatch that remembers its laps
  const start = Date.now(), steps = []; let last = start;
  return { lap(name) { const now = Date.now(); steps.push({ name, seconds: (now - last) / 1000 }); say(`  ${name}: ${((now - last) / 1000).toFixed(1)} s`); last = now; }, end: () => ({ seconds: +((last - start) / 1000).toFixed(1), steps: steps.map(s => ({ ...s, seconds: +s.seconds.toFixed(1) })) }) };
}
async function cluster(time) {
  run('kind', 'create', 'cluster', '--name', 'drill', '--wait', '120s'); time?.lap('New cluster');
  kubectl('create', 'secret', 'generic', 'db', '--from-literal=password=' + password);
  kubectl('apply', '-f', new URL('db.yaml', import.meta.url).pathname);
  await until('the database pod', () => kubectl('get', 'pod', 'db-0', '-o', 'jsonpath={.status.phase}') === 'Running'); time?.lap('Database pod');
}
// The vault is outside the cluster. It keeps a full copy and then every change, as soon as it happens.
async function protect(n) {
  if (n > 1) remove('vault');
  outside('vault', 'sleep', 'infinity');
  vault(`mkdir -p /vault/wal; pg_receivewal --slot vault --create-slot --if-not-exists`);
  run('docker', 'exec', '-d', 'vault', 'pg_receivewal', '--slot', 'vault', '-D', '/vault/wal', '--synchronous');
  vault('pg_basebackup -D /vault/base -X none --checkpoint=fast');
}
function order() { outside('customer', 'bash', '-c', `echo "insert into orders (item) values ('tea') returning id, extract(epoch from at) \\watch 0.05" | psql -AtXq`); }
const ordered = () => run('docker', 'logs', 'customer').split('\n').map(l => l.match(/^(\d+)\|([\d.]+)$/)).filter(Boolean).map(m => ({ id: +m[1], at: +m[2] }));
async function restore(time, moment) {
  vault('cd /vault/wal; for f in *.partial; do [ ! -e "$f" ] || cp "$f" "${f%.partial}"; done'); // the last file is never complete
  const settings = [`restore_command = 'cp /data/wal/%f %p'`, `recovery_target_action = 'promote'`, ...(moment ? [`recovery_target_time = '${moment}'`] : [])].join('\n');
  execFileSync('bash', ['-c', `set -o pipefail; docker exec vault tar -C /vault -c base wal | kubectl --context kind-drill exec -i db-0 -- bash -ec 'rm -rf /data/*; tar -C /data -x; mv /data/base /data/pg; echo "$0" >> /data/pg/postgresql.auto.conf; touch /data/pg/recovery.signal; chown -R postgres:postgres /data; touch /data/go' "$0"`, settings], { stdio: ['ignore', 'ignore', 'pipe'] });
  time.lap('Backup copied');
  await until('the first new order', () => sql("insert into orders (item) values ('first tea after the disaster') returning id")); time.lap('Changes replayed, first new order');
}
// What the customers were promised, compared with what is in the database now
function compare(promised, before = Infinity) {
  const [count, last, at] = sql(`select count(*), max(id), extract(epoch from max(at)) from orders where item = 'tea'`).split('|').map(Number);
  const kept = promised.filter(o => o.id <= last).length, end = promised.filter(o => o.at <= before).at(-1);
  if (count < kept) throw new Error(`there are holes: ${count} orders, ${kept} promised`);
  return { orders: promised.length, lost: promised.filter(o => o.id > last && o.at <= before).length, after: promised.filter(o => o.at > before).length, dataAge: +Math.max(0, end.at - at).toFixed(2) };
}

try { remove('vault', 'customer'); } catch {}
run('kind', 'delete', 'cluster', '--name', 'drill');
say('A shop with customers'); await cluster(); kubectl('exec', 'db-0', '--', 'touch', '/data/go');
await until('the database', () => sql('select 1 from orders limit 1') === '' && kubectl('get', 'pod', 'db-0', '-o', 'jsonpath={.status.containerStatuses[0].ready}') === 'true');
await protect(1); order(); await sleep(30000);

say('Disaster 1: the whole cluster is gone, disks included');
let time = watch(); run('kind', 'delete', 'cluster', '--name', 'drill'); time.lap('Everything destroyed'); time = watch();
await cluster(time); await restore(time);
const disaster = { ...time.end(), ...compare(ordered()) }; say(disaster);

say('Disaster 2: somebody deletes all orders'); remove('customer');
await protect(2); order(); await sleep(20000);
const moment = sql('select clock_timestamp()'), before = Date.parse(moment.replace(' ', 'T').replace(/\+00$/, 'Z')) / 1000;
sql('delete from orders'); await sleep(5000); // until somebody notices
time = watch(); const promised = ordered(); remove('customer');
kubectl('exec', 'db-0', '--', 'rm', '/data/go'); kubectl('delete', 'pod', 'db-0');
await until('the database pod', () => kubectl('get', 'pod', 'db-0', '-o', 'jsonpath={.status.phase}') === 'Running'); time.lap('Database stopped');
await restore(time, moment);
const mistake = { ...time.end(), ...compare(promised, before) }; say(mistake);

const file = new URL('web/drills.json', import.meta.url), old = existsSync(file) ? JSON.parse(readFileSync(file)) : [];
const drill = { at: new Date().toISOString().slice(0, 16) + 'Z', postgres: sql('show server_version').split(' ')[0], kubernetes: JSON.parse(kubectl('version', '-o', 'json')).serverVersion.gitVersion, limit: LIMIT, disaster, mistake };
writeFileSync(file, JSON.stringify([...old, drill].slice(-52), null, 1) + '\n');
remove('vault'); run('kind', 'delete', 'cluster', '--name', 'drill');
const missed = [disaster, mistake].filter(d => d.seconds > LIMIT.seconds || d.dataAge > LIMIT.dataAge);
if (missed.length) { console.error('Too slow, or too much lost.'); process.exit(1); }
