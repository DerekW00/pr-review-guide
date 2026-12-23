---
id: race-check-then-write
title: What stops another request changing what this code just read?
glance: Read, decide, write is right for one request and can be wrong for two at once.
version: 1
status: draft
wave: 2
license: CC-BY-4.0
apply: Two requests run this for the same row at the same moment. What is the final state?
points:
  - id: a
    text: The read the write relies on.
  - id: b
    text: The guard between that read and the write.
sources:
  - title: PostgreSQL, transaction isolation
    url: https://www.postgresql.org/docs/current/transaction-iso.html
---

## Problem and solution

Test card. Another request can write between a read and the write that depends on it.

Use a row lock or a conditional write.

## Does not apply when

- There is one writer by design.
- The condition is inside one atomic statement.

## Check in this diff

The read the write depends on, and the lock or condition that guards it.
