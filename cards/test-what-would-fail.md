---
id: test-what-would-fail
title: "Which wrong version of the code would make this test fail?"
glance: "A test proves only what its assertions can tell apart."
version: 1
status: draft
wave: 2
license: CC-BY-4.0
apply: "Change the function to return a wrong but well-formed result. Which line of this test catches it?"
points:
  - id: a
    text: "One wrong implementation that the test must reject."
  - id: b
    text: "A comparison with a specific expected value, not only a check that something exists."
  - id: c
    text: "The mocked parts are not the behavior under test."
sources:
  - title: "DeMillo, Lipton, Sayward: Hints on Test Data Selection (IEEE Computer, April 1978)"
    url: "https://www.inf.pucrs.br/~zorzo/cs/demillo-mutants.pdf"
  - title: "Stryker Mutator docs: Introduction to mutation testing"
    url: "https://stryker-mutator.io/docs/"
  - title: "Jest docs: Expect"
    url: "https://jestjs.io/docs/expect"
  - title: "Software Engineering at Google, chapter 12: Unit Testing"
    url: "https://abseil.io/resources/swe-book/html/ch12.html"
  - title: "Software Engineering at Google, chapter 13: Test Doubles"
    url: "https://abseil.io/resources/swe-book/html/ch13.html"
---

## Problem and solution

A team changes how an order total is calculated. A test calls the function and checks that the result is defined. The new code applies the discount twice. The result is still a number, so the test passes. Every discounted order now charges too little. The team finds this weeks later in the accounts.

The test ran the code. It did not tell a right answer from a wrong one.

The decision is to name a wrong version of the code that the test must reject. Then assert something that differs between the right version and that wrong one. Usually this is a specific expected value, chosen so that a likely mistake gives another value. Mutation testing automates part of this check. A tool makes small changes to the code, runs the tests, and reports the changes that no test catches.

The cost is that you must work out the expected value for each case. You must also update it when the intended behavior changes. A test that compares too much can fail on changes that do not matter.

```ts
const order = { price: 100, discountPercent: 10 };

// Passes for 90, 81 and 0.
expect(total(order)).toBeDefined();

// Fails if the discount is applied twice or not at all.
expect(total(order)).toBe(90);
```

## Does not apply when

- The test is a smoke test, and its stated purpose is only to show that the code runs.

## Check in this diff

- Does each new assertion compare a value, or only check that something exists or was called?
- Is the behavior under test replaced by a mock? Then the real code does not run, and the test cannot catch its errors.
- Break the changed line in your head, or for real on your machine. Does a test fail?
