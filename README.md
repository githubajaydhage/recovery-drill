# Recovery drill

**Results: https://githubajaydhage.github.io/recovery-drill/**

Many teams have backups. Few have ever tried to come back from one. This drill does it every week, on a real Kubernetes cluster with a real Postgres database, while customers keep ordering. It publishes how long the way back took and what was lost, good or bad.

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
