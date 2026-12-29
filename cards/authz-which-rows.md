---
id: "authz-which-rows"
title: "Which rows may this caller touch, and where is that enforced?"
glance: "Sign-in proves who the caller is. Each query must still limit the rows to those the caller may access."
version: 1
status: "draft"
wave: 1
license: "CC-BY-4.0"
apply: "A user of tenant A sends this request with an id of tenant B. What comes back?"
points:
  - id: "a"
    text: "You name the id that comes from the request, and you treat it as not trusted."
  - id: "b"
    text: "You name the owner or tenant condition and the place that enforces it."
  - id: "c"
    text: "You show that the tenant comes from the checked session, or that the server checks it against that session."
sources:
  - title: "OWASP API Security Top 10 2023: Broken Object Level Authorization"
    url: "https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/"
  - title: "OWASP Cheat Sheet: Multi-Tenant Security"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html"
  - title: "PostgreSQL documentation: Row Security Policies"
    url: "https://www.postgresql.org/docs/current/ddl-rowsecurity.html"
---

## Problem and solution

An app serves many companies. An endpoint returns one invoice by its id. It checks that the caller is signed in, then it loads the row. In tests, each user asks for their own invoices, so all tests pass.

Later, a signed-in user changes the id in the request. The query finds the row, and the server returns the invoice of a different company. Nothing crashes, so no error tells the team.

The decision is to limit the rows on the server, for each access by id. Take the tenant from the session that the server checked. If the request names a tenant, first check that this user belongs to it. Put the condition in the query itself, for reads, updates and deletes. Inside one tenant, a user can also need a narrower rule, such as owner only.

```ts
// Finds any tenant's invoice.
db.invoice.findFirst({ where: { id: req.params.id } })

// If tenantId has a value, finds it only in that tenant.
db.invoice.findFirst({
  where: { id: req.params.id, tenantId: session.tenantId },
})
```

A shared data layer or database row security can also enforce the rule. Then know which paths skip it. For example, a PostgreSQL table owner normally bypasses row security.

The cost is that each new query needs this thought, and tests need a second tenant.

## Does not apply when

- The data is public by design, and this query only reads it.
- A lower layer limits every query to the caller, and this query goes through that layer.

## Check in this diff

- Where does each id in the query come from?
- Is the owner or tenant condition in the same query? If not, which layer adds it?
- Where does the tenant value come from? If it is missing, the query must fail, not run without the filter.
- Is there a test where one tenant asks for a row of another tenant?
