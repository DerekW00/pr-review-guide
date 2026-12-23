---
id: authz-which-rows
title: Which rows may this caller touch, and where is that enforced?
glance: Sign-in proves who the caller is. Each query must still limit the rows to that caller's.
version: 1
status: approved
wave: 1
license: CC-BY-4.0
apply: A user of tenant A sends this request with an id of tenant B. What comes back?
points:
  - id: a
    text: The id comes from the request and is not trusted.
  - id: b
    text: The tenant condition and where it is enforced.
  - id: c
    text: The tenant comes from the server-side session.
sources:
  - title: OWASP, broken object level authorization
    url: https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/
---

## Problem and solution

Test card. An id in a request is a claim, not a permission.

Put the owner condition in the same query as the id, for example `where: { id, tenantId }`.

## Does not apply when

- The data is public by design.
- A lower layer scopes every query.

## Check in this diff

1. Where the id in the query comes from.
2. The owner or tenant condition in the same query.
