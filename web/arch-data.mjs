// The parts, the steps and the setup that arch.mjs shows
export default {
 "lead": "A shop takes orders on a real cluster. The drill destroys it, brings it back from a vault outside of the cluster, and compares the result with what customers were promised.",
 "parts": {
  "drill": {
   "at": "2 1",
   "name": "Drill script",
   "what": "One file that builds, destroys, restores and measures. It only touches a cluster and containers that it creates itself.",
   "code": {
    "file": "drill.mjs",
    "line": 22,
    "lines": 6,
    "text": "async function cluster(time) {\n  run('kind', 'create', 'cluster', '--name', 'drill', '--wait', '120s'); time?.lap('New cluster');\n  kubectl('create', 'secret', 'generic', 'db', '--from-literal=password=' + password);\n  kubectl('apply', '-f', new URL('db.yaml', import.meta.url).pathname);\n  await until('the database pod', () => kubectl('get', 'pod', 'db-0', '-o', 'jsonpath={.status.phase}') === 'Running'); time?.lap('Database pod');\n}"
   }
  },
  "changes": {
   "at": "3 1",
   "name": "Every change",
   "what": "Postgres sends each change to the vault the moment it happens. This is why almost nothing is lost, however old the full copy is.",
   "code": {
    "file": "drill.mjs",
    "line": 33,
    "lines": 1,
    "text": "run('docker', 'exec', '-d', 'vault', 'pg_receivewal', '--slot', 'vault', '-D', '/vault/wal', '--synchronous');"
   }
  },
  "customer": {
   "at": "1 2",
   "name": "Customers",
   "what": "Order about 20 times a second, all the time. Each confirmed order is written down outside of the cluster. That list is the truth.",
   "code": {
    "file": "drill.mjs",
    "line": 36,
    "lines": 1,
    "text": "function order() { outside('customer', 'bash', '-c', `echo \"insert into orders (item) values ('tea') returning id, extract(epoch from at) \\\\watch 0.05\" | psql -AtXq`); }"
   }
  },
  "db": {
   "at": "2 2",
   "name": "Database",
   "what": "Postgres 18 in the cluster, with a disk. It waits for a signal before it starts, so a backup can be put in place first.",
   "code": {
    "file": "db.yaml",
    "line": 28,
    "lines": 1,
    "text": "command: [bash, -c, 'until [ -e /data/go ]; do sleep 0.2; done; exec docker-entrypoint.sh postgres']"
   }
  },
  "vault": {
   "at": "4 2",
   "name": "Vault",
   "what": "A container next to the cluster, not in it. When the cluster is gone, the vault is still there.",
   "code": {
    "file": "drill.mjs",
    "line": 29,
    "lines": 6,
    "text": "async function protect(n) {\n  if (n > 1) remove('vault');\n  outside('vault', 'sleep', 'infinity');\n  vault(`mkdir -p /vault/wal; pg_receivewal --slot vault --create-slot --if-not-exists`);\n  run('docker', 'exec', '-d', 'vault', 'pg_receivewal', '--slot', 'vault', '-D', '/vault/wal', '--synchronous');\n  vault('pg_basebackup -D /vault/base -X none --checkpoint=fast');"
   }
  },
  "full": {
   "at": "3 3",
   "name": "Full copy",
   "what": "Taken once, while the shop is open. The changes are played on top of it.",
   "code": {
    "file": "drill.mjs",
    "line": 34,
    "lines": 1,
    "text": "vault('pg_basebackup -D /vault/base -X none --checkpoint=fast');"
   }
  },
  "check": {
   "at": "2 3",
   "name": "Comparison",
   "what": "Compares the database with the list of confirmed orders: how many are missing, and are there holes in between?",
   "code": {
    "file": "drill.mjs",
    "line": 46,
    "lines": 6,
    "text": "function compare(promised, before = Infinity) {\n  const [count, last, at] = sql(`select count(*), max(id), extract(epoch from max(at)) from orders where item = 'tea'`).split('|').map(Number);\n  const kept = promised.filter(o => o.id <= last).length, end = promised.filter(o => o.at <= before).at(-1);\n  if (count < kept) throw new Error(`there are holes: ${count} orders, ${kept} promised`);\n  return { orders: promised.length, lost: promised.filter(o => o.id > last && o.at <= before).length, after: promised.filter(o => o.at > before).length, dataAge: +Ma …\n}"
   }
  },
  "page": {
   "at": "1 3",
   "name": "This page",
   "what": "Shows the numbers of every drill, good or bad. A drill that takes longer than 5 minutes, or loses more than 5 seconds, fails.",
   "code": {
    "file": "drill.mjs",
    "line": 78,
    "lines": 2,
    "text": "const missed = [disaster, mistake].filter(d => d.seconds > LIMIT.seconds || d.dataAge > LIMIT.dataAge);\nif (missed.length) { console.error('Too slow, or too much lost.'); process.exit(1); }"
   }
  }
 },
 "links": [
  "customer db",
  "drill db",
  "db changes",
  "changes vault",
  "db full",
  "full vault",
  "vault db",
  "db check",
  "customer check",
  "check page"
 ],
 "flows": [
  {
   "name": "The cluster is gone",
   "steps": [
    {
     "path": "customer db",
     "say": "Customers order all the time. Nobody stops for the drill."
    },
    {
     "path": "db changes vault",
     "say": "Every order is in the vault a moment later."
    },
    {
     "path": "drill db",
     "say": "The drill deletes the whole cluster, disks included.",
     "code": {
      "file": "drill.mjs",
      "line": 60,
      "lines": 1,
      "text": "let time = watch(); run('kind', 'delete', 'cluster', '--name', 'drill'); time.lap('Everything destroyed'); time = watch();"
     }
    },
    {
     "path": "drill db",
     "say": "It starts a new cluster and an empty database, which waits.",
     "code": {
      "file": "drill.mjs",
      "line": 61,
      "lines": 1,
      "text": "await cluster(time); await restore(time);"
     }
    },
    {
     "path": "vault db",
     "say": "The full copy and all changes go from the vault to the new disk.",
     "code": {
      "file": "drill.mjs",
      "line": 41,
      "lines": 1,
      "text": "execFileSync('bash', ['-c', `set -o pipefail; docker exec vault tar -C /vault -c base wal | kubectl --context kind-drill exec -i db-0 -- bash -ec 'rm -rf /data/*; ta …"
     }
    },
    {
     "path": "vault db",
     "say": "Postgres starts, plays every change again, and opens for new orders.",
     "code": {
      "file": "drill.mjs",
      "line": 40,
      "lines": 1,
      "text": "const settings = [`restore_command = 'cp /data/wal/%f %p'`, `recovery_target_action = 'promote'`, ...(moment ? [`recovery_target_time = '${moment}'`] : [])].join('\\n');"
     }
    },
    {
     "path": "customer check page",
     "say": "What customers were promised is compared with what is there. The result is published."
    }
   ]
  },
  {
   "name": "Somebody deletes all orders",
   "steps": [
    {
     "path": "customer db",
     "say": "The program works, but somebody runs the wrong command. All orders are gone, in the database and in the live stream too.",
     "code": {
      "file": "drill.mjs",
      "line": 67,
      "lines": 1,
      "text": "sql('delete from orders'); await sleep(5000); // until somebody notices"
     }
    },
    {
     "path": "drill db",
     "say": "The database is stopped. The cluster itself is fine and stays."
    },
    {
     "path": "vault db",
     "say": "The full copy goes back in, with one more line: play the changes, but stop at the moment before the mistake.",
     "code": {
      "file": "drill.mjs",
      "line": 40,
      "lines": 1,
      "text": "const settings = [`restore_command = 'cp /data/wal/%f %p'`, `recovery_target_action = 'promote'`, ...(moment ? [`recovery_target_time = '${moment}'`] : [])].join('\\n');"
     }
    },
    {
     "path": "db check",
     "say": "Everything up to that moment is back. Orders that came in after it have to be entered again, and the page says how many."
    }
   ]
  }
 ],
 "setup": [
  {
   "has": "drill",
   "say": "Get the code. You need docker, kind, kubectl and Node.",
   "run": "git clone https://github.com/githubajaydhage/recovery-drill\ncd recovery-drill"
  },
  {
   "has": "customer db vault changes full check page",
   "say": "Run the drill. It takes a few minutes, tells you every step, and cleans up behind itself.",
   "run": "node drill.mjs"
  },
  {
   "has": "page",
   "say": "Look at the numbers, or open the page with them.",
   "run": "cat web/drills.json\npython3 -m http.server -d web 8000"
  },
  {
   "has": "changes full vault",
   "say": "The same protection for your own Postgres, on a machine that is not part of the cluster. The user needs the right to replicate.",
   "run": "pg_receivewal --slot vault --create-slot --if-not-exists\npg_receivewal --slot vault -D /vault/wal --synchronous &\npg_basebackup -D /vault/base -X none --checkpoint=fast"
  }
 ],
 "real": [
  "Keep the vault in another account and another region, for example with CloudNativePG, pgBackRest or WAL-G. The idea stays the same.",
  "Take a new full copy regularly, or playing the changes takes longer every week.",
  "Raise an alarm when the newest change in the vault is older than a minute. A silent backup is the usual surprise."
 ],
 "repo": "recovery-drill",
 "commit": "90d1a9ca2bfb"
};
