---
id: schema-lock-blocks-writes
title: "What does this statement lock, and for how long on the largest table?"
glance: "A schema statement can block writes for as long as it scans or rewrites the table."
version: 1
status: draft
wave: 2
license: CC-BY-4.0
apply: "This runs on a 200-million-row table under traffic. Which requests wait?"
points:
  - id: a
    text: "I named what is blocked: reads, writes, or both, and on which tables."
  - id: b
    text: "I said whether the lock time grows with the table size."
  - id: c
    text: "I named the online form, or said why it is not needed."
sources:
  - title: "PostgreSQL documentation: ALTER TABLE"
    url: "https://www.postgresql.org/docs/current/sql-altertable.html"
  - title: "PostgreSQL documentation: CREATE INDEX"
    url: "https://www.postgresql.org/docs/current/sql-createindex.html"
  - title: "PostgreSQL documentation: Explicit Locking"
    url: "https://www.postgresql.org/docs/current/explicit-locking.html"
  - title: "PostgreSQL documentation: System Information Functions (pg_blocking_pids)"
    url: "https://www.postgresql.org/docs/current/functions-info.html"
  - title: "PostgreSQL documentation: Client Connection Defaults (lock_timeout)"
    url: "https://www.postgresql.org/docs/current/runtime-config-client.html"
---

## Problem and solution

This card is about PostgreSQL.

A migration adds an index. On a laptop it finishes at once. In production the table is large, and the index build takes minutes. Reads still work, but every insert, update and delete on that table waits. Requests pile up and users see timeouts.

A schema statement takes a table lock. The lock type decides who waits. A plain `CREATE INDEX` blocks writes. Many `ALTER TABLE` forms block reads too. The transaction normally holds the lock until it ends. A statement that is still waiting for its lock can also make later queries wait behind it.

The decision is to use an online form, where one exists, when the table is large and busy.

```sql
CREATE INDEX CONCURRENTLY orders_user_idx ON orders (user_id);

-- Run these two in separate transactions.
ALTER TABLE orders ADD CONSTRAINT total_ok CHECK (total >= 0) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT total_ok;
```

The cost: more steps and more time. A concurrent build cannot run inside a transaction block. If it fails during the build, it can leave an invalid index. Drop that index and try again. `NOT VALID` skips the scan of old rows, but the statement still takes a lock that blocks writes. Commit it at once. The later validation lets writes continue.

## Does not apply when

- The table is new in this change and has no foreign key to an existing table.
- The table is small and will stay small.
- The database is not PostgreSQL. This card does not cover the lock rules of other engines.

## Check in this diff

- Is there a `CREATE INDEX` without `CONCURRENTLY`?
- Is there an added check or foreign key constraint without `NOT VALID`?
- Is there a `SET NOT NULL`? It normally scans the whole table. A valid `CHECK` constraint that proves there are no nulls lets it skip the scan.
- Is a foreign key added with `ALTER TABLE`? This also takes a lock on the referenced table, and that lock blocks writes there.
- Does a column type change? This normally rewrites the table and its indexes.
- Does the migration tool put all statements in one transaction? Then each lock stays until that transaction ends.
- Is there a `lock_timeout`? It limits how long a statement waits for a lock, so a waiting migration cannot hold up later queries without limit. It does not limit how long a lock is held.
