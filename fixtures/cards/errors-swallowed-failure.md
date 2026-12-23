---
id: errors-swallowed-failure
title: When this fails, who finds out?
glance: A catch that only logs or returns a default makes a failed action look like a success.
version: 1
status: draft
wave: 1
license: CC-BY-4.0
apply: This call fails for every request for one hour. What does the user see, and what tells the team?
points:
  - id: a
    text: What the caller receives after the catch.
  - id: b
    text: Whether that differs from a real success.
  - id: c
    text: The signal that reaches a person, or none.
sources:
  - title: Yuan et al., OSDI 2014
    url: https://www.usenix.org/conference/osdi14/technical-sessions/presentation/yuan
---

## Problem and solution

Test card. A catch decides what the caller sees when the work fails.

Return a result the caller can tell apart from success, or let the error pass on.

## Does not apply when

- The failure is expected and has a designed fallback, such as a cache miss.

## Check in this diff

- What the caller gets after the catch.
- Which error kinds land in it.
