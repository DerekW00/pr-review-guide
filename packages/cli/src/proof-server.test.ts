import { connect } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { gather } from "./fake-api.fixtures.js";
import { startProofServer, type ProofAnswer, type ProofServer } from "./proof-server.js";

let server: ProofServer | undefined;

afterEach(async () => {
  await server?.close();
});

async function serve(answer: ProofAnswer): Promise<ProofServer> {
  server = await startProofServer(answer);
  return server;
}

const headers = { "content-type": "text/event-stream" };

describe("startProofServer", () => {
  it("listens on this machine only, records each request and gives the answer of the caller", async () => {
    const { origin, requests } = await serve(({ path }, earlier) => ({
      status: 200,
      headers,
      body: `${path} after ${earlier.length}`,
    }));
    expect(new URL(origin).hostname).toBe("127.0.0.1");
    const body = JSON.stringify({ input: "sentinel" });
    const first = await fetch(`${origin}/v1/responses`, { method: "POST", headers: { "x-test": "1" }, body });
    expect(first.headers.get("content-type")).toBe("text/event-stream");
    expect(await first.text()).toBe("/v1/responses after 0");
    expect(await (await fetch(`${origin}/v1/models`)).text()).toBe("/v1/models after 1");
    expect(requests).toMatchObject([
      { method: "POST", path: "/v1/responses", headers: { "x-test": "1" }, text: body, json: { input: "sentinel" } },
      { method: "GET", path: "/v1/models", text: "", json: null },
    ]);
  });

  it("answers an upgrade with 426 and does not count it as a request", async () => {
    const { origin, requests } = await serve(() => ({ status: 200, body: "" }));
    const socket = connect(Number(new URL(origin).port), "127.0.0.1");
    socket.write(
      "GET /v1/responses HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
    );
    const chunks = await gather<unknown>(socket);
    expect(chunks.map(String).join("")).toMatch(/^HTTP\/1\.1 426 /);
    expect(requests).toEqual([]);
  });

  it("answers 500 when the caller cannot answer", async () => {
    const { origin, requests } = await serve(() => {
      throw new Error("no answer");
    });
    expect((await fetch(origin)).status).toBe(500);
    expect(requests).toHaveLength(1);
  });
});
