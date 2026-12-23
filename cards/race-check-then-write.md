---
id: race-check-then-write
title: "What stops another request changing what this code just read?"
glance: "Read, decide, write is right for one request and can be wrong for two at once."
version: 1
status: draft
wave: 2
license: CC-BY-4.0
apply: "Two requests run this for the same row at the same moment. What is the final state?"
points:
  - id: a
    text: "I named the read that the write relies on."
  - id: b
    text: "I said that a transaction at the default isolation level is not a guard by itself."
  - id: c
    text: "I named the guard, or said why only one writer can exist."
sources:
  - title: "PostgreSQL documentation: Transaction Isolation"
    url: "https://www.postgresql.org/docs/current/transaction-iso.html"
  - title: "PostgreSQL documentation: Explicit Locking"
    url: "https://www.postgresql.org/docs/current/explicit-locking.html"
  - title: "PostgreSQL documentation: Constraints"
    url: "https://www.postgresql.org/docs/current/ddl-constraints.html"
---

## Problem and solution

A coupon has one use left. Two requests arrive at the same moment. Each one reads "1 left" and gives the discount. Each one then writes "0 left". The shop gave two discounts for one coupon. No error appears, and a test with one request passes.

The problem: another request can change the row between the read and the write. A transaction alone may not close it. In PostgreSQL the default level is Read Committed, and a plain `SELECT` there does not lock the row.

The decision is how to guard the write. One way is to put the check inside the write:

```sql
UPDATE coupons SET uses_left = uses_left - 1
WHERE id = 7 AND uses_left > 0;
-- 0 rows changed: reject the request
```

In Read Committed, a second update of this row waits. Then it checks the `WHERE` clause again, on the new value.

Other ways: lock the row with `SELECT ... FOR UPDATE` in the same transaction as the write, use a unique constraint when the rule is "only one row may exist", or use the Serializable level for all the transactions that take part.

Each has a limit or a cost. A conditional write is safe here when the condition reads only the row that it changes. A row lock makes other writers wait. A unique constraint covers only uniqueness, and the code must handle its error. Serializable can reject a transaction, so the code must retry it.

## Does not apply when

- Only one writer can exist by design, and something enforces that.
- The condition is inside the write statement and reads only the row that it changes.

## Check in this diff

- Which value does the code read, and which write depends on it?
- Is there a row lock, a conditional write, a unique constraint or the Serializable level?
- If there is a lock, does every path that reads and then writes this row take it?
- If the check is "no row exists yet", a row lock has no row to hold. Is there a unique constraint?
- What does the code do when the guard rejects the request?
