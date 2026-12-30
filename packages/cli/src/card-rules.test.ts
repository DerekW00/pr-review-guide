import { readFileSync } from "node:fs";
import { matchRules, parseFile, parseRulePack, type AreaHit, type ChangedFile } from "@prg/core";
import { describe, expect, it } from "vitest";

function load(name: string) {
  return parseRulePack(JSON.parse(readFileSync(new URL(`../../../rules/${name}`, import.meta.url), "utf8")));
}

const pack = load("cards.json");

const CASES: [path: string, line: string, expected: string[]][] = [
  ["src/a.ts", "+  } catch (e) {}", ["errors-swallowed-failure:Confirmed"]],
  ["src/a.ts", "+  try { x() } catch { /* ignore */ }", ["errors-swallowed-failure:Confirmed"]],
  ["src/a.ts", "+  await send().catch(() => {})", ["errors-swallowed-failure:Confirmed"]],
  ["src/a.ts", "+  } catch (error) {", ["errors-swallowed-failure:Likely"]],
  ["src/a.ts", "+  // catch (e) {}", []],
  ["src/a.ts", "+  const s = \"catch (e) {}\";", []],
  ["src/a.py", "+    except ValueError:", ["errors-swallowed-failure:Likely"]],
  ["src/a.ts", "+  await p.catch(handleError)", []],
  ["src/a.ts", "+  retries: 3,", ["retry-which-errors:Likely"]],
  ["src/a.ts", "+  await pRetry(() => call(), opts)", ["retry-which-errors:Likely"]],
  ["src/a.ts", "-  maxRetries: 5,", ["retry-which-errors:Likely"]],
  ["src/a.ts", "+  if (retries === 3) stop()", []],
  ["src/a.ts", "+  onRetry(); retryButton()", []],
  ["src/a.py", "+@retry(stop=stop_after_attempt(3))", ["retry-which-errors:Likely"]],
  ["src/pay.ts", "+  const idempotencyKey = req.headers.get(k)", ["idempotency-repeat-is-safe:Confirmed"]],
  ["src/pay.ts", "+  headers: { \"Idempotency-Key\": key }", []],
  ["src/webhooks/stripe.ts", "+  await db.invoice.create({ data })", ["idempotency-repeat-is-safe:Likely"]],
  ["src/stripeWebhook.ts", "+  await mailer.sendEmail(to)", ["idempotency-repeat-is-safe:Likely"]],
  ["src/webhooks/stripe.ts", "+  res.send(200)", []],
  ["src/lib/x.ts", "+  await db.invoice.create({ data })", []],
  ["src/a.ts", "+  timeout: 5000,", ["timeout-on-outbound-call:Likely"]],
  ["src/a.ts", "+  signal: AbortSignal.timeout(3000),", ["timeout-on-outbound-call:Likely"]],
  ["src/a.ts", "-  timeout: 5000,", ["timeout-on-outbound-call:Likely"]],
  ["src/a.ts", "+  const timeout = setTimeout(fn, 10)", []],
  ["src/a.ts", "+  if (timeout == null) return", []],
  ["src/a.py", "+    r = requests.get(url, timeout=5)", ["timeout-on-outbound-call:Likely"]],
  ["src/a.go", "+  ctx, cancel := context.WithTimeout(ctx, time.Second)", ["timeout-on-outbound-call:Likely"]],
  ["db/migrations/1.sql", "+ALTER TABLE users DROP COLUMN nick;", ["migration-old-code-still-runs:Confirmed"]],
  ["db/migrations/1.sql", "+alter table users rename column a to b;", ["migration-old-code-still-runs:Confirmed"]],
  ["db/migrations/1.sql", "+ALTER TABLE users ALTER COLUMN a SET NOT NULL;", ["migration-old-code-still-runs:Confirmed", "schema-lock-blocks-writes:Likely"]],
  ["db/migrations/1.sql", "+ALTER TABLE users ADD COLUMN b text;", []],
  ["db/migrations/1.sql", "+-- DROP COLUMN later", []],
  ["db/migrations/1.ts", "+  await knex.schema.table('u', t => t.dropColumn('a'))", ["migration-old-code-still-runs:Likely"]],
  ["db/migrations/1.sql", "+CREATE INDEX idx_a ON users (a);", ["schema-lock-blocks-writes:Likely"]],
  ["db/migrations/1.sql", "+CREATE INDEX CONCURRENTLY idx_a ON users (a);", []],
  ["db/migrations/1.sql", "+create unique index  concurrently idx_a on users (a);", []],
  ["db/migrations/1.sql", "+ALTER TABLE a ADD CONSTRAINT fk FOREIGN KEY (b) REFERENCES c (id);", ["schema-lock-blocks-writes:Likely"]],
  ["db/migrations/1.sql", "+ALTER TABLE a ADD CONSTRAINT fk FOREIGN KEY (b) REFERENCES c (id) NOT VALID;", []],
  ["src/routes/doc.ts", "-    where: { id, tenantId },", ["authz-which-rows:Likely"]],
  ["src/routes/doc.ts", "+  const doc = await db.doc.findUnique({ where: { id } })", ["authz-which-rows:Likely"]],
  ["src/lib/doc.ts", "+  const doc = await db.doc.findUnique({ where: { id } })", []],
  ["src/app/api/docs/route.ts", "+  const docs = await prisma.doc.findMany()", ["authz-which-rows:Likely"]],
  ["src/a.ts", "+  await prisma.$transaction(async (tx) => {", ["race-check-then-write:Likely"]],
  ["src/a.ts", "-  await db.transaction(async (tx) => {", ["race-check-then-write:Likely"]],
  ["q/x.sql", "+SELECT * FROM a WHERE id = $1 FOR UPDATE;", ["race-check-then-write:Likely"]],
  ["src/a.ts", "+  const q = `SELECT 1 FOR UPDATE`", []],
  ["api/user.proto", "-  string nick = 3;", ["compat-old-readers-and-writers:Likely"]],
  ["api/openapi.yaml", "+      required: [id]", ["compat-old-readers-and-writers:Likely"]],
  ["src/index.ts", "-export { foo } from './foo'", ["compat-old-readers-and-writers:Likely"]],
  ["src/a.ts", "+  if (await isFeatureEnabled('new-checkout', user)) {", ["rollout-how-to-stop:Likely"]],
  ["src/a.ts", "-  if (featureFlags.newCheckout) {", ["rollout-how-to-stop:Likely"]],
  ["src/cli.ts", "+  if (flags.verbose) log()", []],
  ["src/prompts/summarize.md", "+You are a careful assistant.", ["evals-evidence-for-prompt-change:Likely"]],
  ["src/agent/system_prompt.py", "+x = 1", ["evals-evidence-for-prompt-change:Likely"]],
  ["src/agent/tools.ts", "+    inputSchema: z.object({ q: z.string() }),", ["evals-evidence-for-prompt-change:Likely"]],
  ["src/agent/tools.ts", "+    name: 'search',", []],
  ["src/a.test.ts", "+  expect(result).toBeDefined()", ["test-what-would-fail:Likely"]],
  ["src/a.test.ts", "+  expect(result).toEqual({ id: 1 })", []],
  ["src/a.test.ts", "+  expect(fn).toHaveBeenCalled()", ["test-what-would-fail:Likely"]],
  ["src/a.ts", "+  expect(result).toBeDefined()", []],
  ["tests/test_a.py", "+    assert result", ["test-what-would-fail:Likely"]],
  ["tests/test_a.py", "+    assert result == 3", []],
  ["src/a.test.ts", "+  { timeout: 10000 },", ["timeout-on-outbound-call:Possible"]],
  ["src/__tests__/a.ts", "+  } catch (e) {}", ["errors-swallowed-failure:Possible"]],
  ["tests/test_a.py", "+    except ValueError:", ["errors-swallowed-failure:Possible"]],
  ["playwright.config.ts", "+  retries: 2,", ["retry-which-errors:Likely"]],
];

function hits(path: string, line: string): AreaHit[] {
  const patch = `@@ -10,1 +10,1 @@\n${line}`;
  const file: ChangedFile = { path, previousPath: null, status: "modified", patch, additions: 1, deletions: 0 };
  return matchRules([file], parseFile(file), pack);
}

describe("rules/cards.json", () => {
  it.each(CASES)("labels %s %j", (path, line, expected) => {
    const found = [...new Set(hits(path, line).map((hit) => `${hit.area}:${hit.label}`))];

    expect(found.sort()).toEqual([...expected].sort());
  });

  it("holds 19 rules with distinct ids in 12 areas and sets no depth", () => {
    expect(pack.rules).toHaveLength(19);
    expect(new Set(pack.rules.map((rule) => rule.id)).size).toBe(19);
    expect(new Set(pack.rules.map((rule) => rule.area)).size).toBe(12);
    expect(pack.areaDepths).toBeUndefined();
  });

  it("has a line in the table for every rule", () => {
    const hit = new Set(CASES.flatMap(([path, line]) => hits(path, line).map((each) => each.ruleId)));

    expect([...hit].sort()).toEqual(pack.rules.map((rule) => rule.id).sort());
  });

  it("shares no rule id with the triage pack", () => {
    const triage = new Set(load("default.json").rules.map((rule) => rule.id));

    expect(pack.rules.filter((rule) => triage.has(rule.id))).toEqual([]);
  });

  it("matches OpenFeature flag checks and .mts files", () => {
    expect(hits("src/a.ts", '+  if (await flags.getBooleanValue("new-summary", false)) {').map((h) => h.ruleId)).toEqual([
      "rollout-flag",
    ]);
    expect(hits("src/a.mts", "+  } catch (e) {}").map((h) => h.ruleId)).toEqual(["errors-empty-catch"]);
  });

  it("runs catch rules quickly on very long space-masked lines", () => {
    const longCatch = `+${" ".repeat(50_000)}!`;
    const longDotCatch = `+.catch((${" ".repeat(40_000)}!) => {})`;
    const started = performance.now();
    expect(hits("src/a.ts", longCatch)).toEqual([]);
    expect(hits("src/a.ts", longDotCatch)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(100);
  });
});
