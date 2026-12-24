import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserError } from "./errors.js";
import { openServer, pageUrl } from "./open.js";
import { noRecordLocation } from "./settings.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };
const server = { origin: "http://127.0.0.1:4321", token: "abc", close: async () => {} };

let root: string;
let webDir: string;
let workbench: Workbench;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-open-"));
  webDir = join(root, "web");
  workbench = createWorkbench({
    run: async () => ({ code: 1, stdout: "", stderr: "" }),
    configDir: root,
    now: () => new Date(2026, 11, 22),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

function build(): void {
  mkdirSync(webDir);
  writeFileSync(join(webDir, "index.html"), "<!doctype html>");
}

describe("pageUrl", () => {
  it("puts the token and the unit in the fragment only", () => {
    expect(pageUrl(server, null)).toBe("http://127.0.0.1:4321/#token=abc");
    expect(pageUrl(server, ref)).toBe("http://127.0.0.1:4321/#token=abc&unit=octo%2Fwidgets%237");
  });
});

describe("openServer", () => {
  it("says to build when there is no page, before a port is opened", async () => {
    const listen = vi.spyOn(Server.prototype, "listen");
    const error: unknown = await openServer({ workbench, webDir, configDir: root, ref: null }).catch(
      (thrown: unknown) => thrown,
    );
    expect(error).toBeInstanceOf(UserError);
    expect((error as UserError).message).toContain("pnpm build");
    expect(listen).not.toHaveBeenCalled();
  });

  it("refuses a ref with no record location, before a port is opened", async () => {
    build();
    const listen = vi.spyOn(Server.prototype, "listen");
    await expect(openServer({ workbench, webDir, configDir: root, ref })).rejects.toThrow(
      noRecordLocation(root, ref).message,
    );
    expect(listen).not.toHaveBeenCalled();
  });

  it("starts the server and gives the page URL", async () => {
    build();
    writeFileSync(
      join(root, "settings.json"),
      JSON.stringify({ recordDirs: { "octo/widgets": join(root, "records") } }),
    );
    const opened = await openServer({ workbench, webDir, configDir: root, ref });
    try {
      expect(opened.url).toBe(pageUrl(opened.server, ref));
    } finally {
      await opened.server.close();
    }
  });

  it("removes the folder of a call whose prg has ended", async () => {
    build();
    const { pid } = spawnSync(process.execPath, ["--version"]);
    const left = mkdtempSync(join(tmpdir(), `prg-writer-${pid}-`));
    const opened = await openServer({ workbench, webDir, configDir: root, ref: null });
    await opened.server.close();
    expect(existsSync(left)).toBe(false);
  });

  it("uses the port of the settings, and names a port that is in use", async () => {
    build();
    const taken = createServer();
    await new Promise<void>((resolve) => taken.listen(0, "127.0.0.1", resolve));
    const { port } = taken.address() as AddressInfo;
    writeFileSync(join(root, "settings.json"), JSON.stringify({ port }));
    try {
      const refused = openServer({ workbench, webDir, configDir: root, ref: null });
      await expect(refused).rejects.toBeInstanceOf(UserError);
      await expect(refused).rejects.toThrow(`port ${port} is in use`);
    } finally {
      await new Promise((resolve) => taken.close(resolve));
    }
    const opened = await openServer({ workbench, webDir, configDir: root, ref: null });
    try {
      expect(opened.server.origin).toBe(`http://127.0.0.1:${port}`);
    } finally {
      await opened.server.close();
    }
  });
});
