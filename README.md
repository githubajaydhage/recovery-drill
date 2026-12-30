# Recovery drill

**Results: https://githubajaydhage.github.io/recovery-drill/**

Many teams have backups. Few have ever tried to come back from one. This drill does it every week, on a real Kubernetes cluster with a real Postgres database, while customers keep ordering. It publishes how long the way back took and what was lost, good or bad.

## Architecture

A shop takes orders on a real cluster. The drill destroys it, brings it back from a vault outside of the cluster, and compares the result with what customers were promised. On the page you can click through the same map, with the code behind every part: https://githubajaydhage.github.io/recovery-drill/#architecture

```mermaid
flowchart LR
  drill["Drill script"]
  changes["Every change"]
  customer["Customers"]
  db["Database"]
  vault["Vault"]
  full["Full copy"]
  check["Comparison"]
  page["This page"]
  customer --> db
  drill --> db
  db --> changes
  changes --> vault
  db --> full
  full --> vault
  vault --> db
  db --> check
  customer --> check
  check --> page
```

**The cluster is gone, step by step**

1. Customers order all the time. Nobody stops for the drill.
2. Every order is in the vault a moment later.
3. The drill deletes the whole cluster, disks included.
4. It starts a new cluster and an empty database, which waits.
5. The full copy and all changes go from the vault to the new disk.
6. Postgres starts, plays every change again, and opens for new orders.
7. What customers were promised is compared with what is there. The result is published.

## Two disasters

1. **The cluster is gone, disks included.** A new cluster is built, the backup is put in place, every later change is replayed, and the shop takes orders again.
2. **Somebody deletes all orders.** The database goes back to the moment before the mistake.

A drill fails when it takes longer than 5 minutes or when more than 5 seconds of data are missing. A failed drill is a red mark in GitHub Actions, which is where you want to find out.

## How the backup works

A container outside the cluster is the vault. It takes a full copy with `pg_basebackup`, and `pg_receivewal` then hands it every change the moment it happens. Both come with Postgres.

The comparison is strict: a customer container writes down every order that the database confirmed. After the recovery, each of them has to be there.

## Run it

```
node drill.mjs    # needs docker, kind and kubectl
```

It creates its own cluster and removes it afterwards. Nothing else is touched. The database is in `db.yaml`, everything else in `drill.mjs`.

## What is different in a real company

The vault belongs in another account and another region. The copies need encryption, and somebody has to delete the old ones. And the restore should run in a separate place, so that the drill never touches production.
