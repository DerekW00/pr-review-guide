---
id: "idempotency-repeat-is-safe"
title: "What happens when this runs twice with the same input?"
glance: "Retries, queues and webhooks can deliver a request twice. A second run must not repeat the effect."
version: 1
status: "draft"
wave: 1
license: "CC-BY-4.0"
apply: "The sender times out after this handler committed, and sends again. What exists twice?"
points:
  - id: "a"
    text: "Names the effects that would repeat."
  - id: "b"
    text: "Uses a key that the sender creates once per intent, not once per attempt."
  - id: "c"
    text: "Checks for a duplicate in one atomic step."
sources:
  - title: "RFC 9110, section 9.2.2: Idempotent Methods"
    url: "https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2"
  - title: "Stripe docs: Receive Stripe events in your webhook endpoint"
    url: "https://docs.stripe.com/webhooks"
  - title: "Amazon SQS docs: at-least-once delivery"
    url: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html"
  - title: "PostgreSQL docs: INSERT, ON CONFLICT clause"
    url: "https://www.postgresql.org/docs/current/sql-insert.html"
  - title: "PostgreSQL docs: Transaction Isolation"
    url: "https://www.postgresql.org/docs/current/transaction-iso.html"
---

## Problem and solution

A handler adds credit to an account when a payment message arrives. It saves the credit, but its reply is lost. The sender does not know that the work is done, so it sends the message again. The handler adds the credit a second time.

Senders tell you to expect repeats. Stripe warns that your webhook endpoint can sometimes get one event twice. Amazon SQS says that a standard queue can, in rare cases, give you a message again.

The decision is to make a repeat safe. Pick a key that stays the same for every attempt at one intent. Here it is the payment id. Record the key under a unique constraint, in the same transaction as the effect. A plain read before the write is not enough, because two runs can both read "not done".

```ts
// Made-up example. paymentId has a unique constraint.
await db.transaction(async (tx) => {
  const isNew = await tx.insertIfAbsent("applied_payments", { paymentId });
  if (!isNew) return;
  await tx.insert("credits", { userId, amount });
});
```

The cost is a stored key, a rule for how long to keep it, and more code paths to test. A database transaction does not cover an email or a call to another service. Those need their own duplicate protection.

## Does not apply when

- The effect is the same by nature. An example is an upsert by a natural key that sets the same values each time. An upsert that adds to a counter is not the same by nature.

## Check in this diff

- Which effects happen on each run: rows, messages, emails, charges, counters.
- Whether the duplicate check is a constraint, or a read followed by a write.
- Whether the key stays the same when the sender tries again.
