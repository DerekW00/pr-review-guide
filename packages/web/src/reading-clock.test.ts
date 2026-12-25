import { describe, expect, it } from "vitest";
import { createReadingClock, type ReadingClock } from "./reading-clock.js";

const s = (seconds: number) => seconds * 1000;

function secondsBySection(clock: ReadingClock): Record<string, number> {
  return Object.fromEntries(clock.take().map(({ section, seconds }) => [section, seconds]));
}

function readFor(clock: ReadingClock, section: string, from: number, seconds: number): void {
  for (let at = from; at < from + seconds; at += 100) clock.input(s(at), section);
  clock.input(s(from + seconds), section);
}

describe("createReadingClock", () => {
  it("counts a gap between two inputs, and at most 120 seconds of it", () => {
    const clock = createReadingClock();
    clock.input(s(0), "a");
    clock.input(s(90), "a");
    expect(secondsBySection(clock)).toEqual({ a: 90 });
    clock.input(s(590), "a");
    expect(secondsBySection(clock)).toEqual({ a: 120 });
  });

  it("counts no more than 120 seconds for a computer that slept", () => {
    const clock = createReadingClock();
    clock.input(s(0), "a");
    clock.input(s(8 * 3600), "a");
    expect(secondsBySection(clock)).toEqual({ a: 120 });
  });

  it("ends the gap when focus is lost and starts a new one when it comes back", () => {
    const clock = createReadingClock();
    clock.input(s(0), "a");
    clock.pause(s(30));
    clock.resume(s(500));
    clock.input(s(510), "a");
    expect(secondsBySection(clock)).toEqual({ a: 40 });
  });

  it("counts nothing while the page is hidden, also when inputs arrive", () => {
    const clock = createReadingClock();
    clock.input(s(0), "a");
    clock.pause(s(10));
    clock.input(s(40), "b");
    clock.input(s(70), "b");
    clock.pause(s(80));
    expect(secondsBySection(clock)).toEqual({ a: 10 });
    clock.resume(s(100));
    clock.input(s(105), "b");
    expect(secondsBySection(clock)).toEqual({ b: 5 });
  });

  it("does not restart a running gap on a second resume", () => {
    const clock = createReadingClock();
    clock.input(s(0), "a");
    clock.resume(s(50));
    clock.input(s(60), "a");
    expect(secondsBySection(clock)).toEqual({ a: 60 });
  });

  it("counts nothing for a clock that goes backwards, then goes on from the new time", () => {
    const clock = createReadingClock();
    clock.input(s(1000), "a");
    clock.input(s(400), "a");
    clock.input(s(430), "a");
    expect(secondsBySection(clock)).toEqual({ a: 30 });
  });

  it("gives a gap to the section at its start", () => {
    const clock = createReadingClock();
    clock.input(s(0), "a");
    clock.input(s(20), "b");
    clock.input(s(25), "b");
    clock.endSeen("a");
    expect(clock.take()).toEqual([
      { section: "a", seconds: 20, endSeen: true },
      { section: "b", seconds: 5, endSeen: false },
    ]);
    expect(clock.take()).toEqual([]);
  });

  it("keeps parts of a second and a seen end until there is a whole second to send", () => {
    const clock = createReadingClock();
    clock.input(0, "a");
    clock.endSeen("a");
    clock.input(600, "a");
    expect(clock.take()).toEqual([]);
    clock.input(1200, "a");
    expect(clock.take()).toEqual([{ section: "a", seconds: 1, endSeen: true }]);
  });

  it("sends a failed send again with the next one", () => {
    const clock = createReadingClock();
    clock.input(s(0), "a");
    clock.endSeen("a");
    clock.input(s(20), "b");
    const failed = clock.take();
    clock.input(s(27), "a");
    clock.input(s(30), "a");
    clock.giveBack(failed);
    expect(clock.take()).toEqual([
      { section: "b", seconds: 7, endSeen: false },
      { section: "a", seconds: 23, endSeen: true },
    ]);
  });

  it("puts the section that was read last at the end, also after failed sends", () => {
    const clock = createReadingClock();
    const sections = () => {
      const items = clock.take();
      clock.giveBack(items);
      return items.map(({ section }) => section);
    };
    clock.input(s(0), "a");
    clock.input(s(30), "b");
    clock.input(s(60), "a");
    clock.input(s(90), "a");
    expect(sections()).toEqual(["b", "a"]);
    expect(sections()).toEqual(["b", "a"]);
    const failed = clock.take();
    clock.input(s(95), "c");
    clock.input(s(120), "c");
    clock.giveBack(failed);
    expect(sections()).toEqual(["b", "a", "c"]);
  });

  it("sends at most 600 seconds for a section and keeps the rest", () => {
    const clock = createReadingClock();
    readFor(clock, "a", 0, 1500);
    expect(secondsBySection(clock)).toEqual({ a: 600 });
    expect(secondsBySection(clock)).toEqual({ a: 600 });
    expect(secondsBySection(clock)).toEqual({ a: 300 });
    expect(secondsBySection(clock)).toEqual({});
  });

  it("sends at most 50 sections and keeps the rest", () => {
    const clock = createReadingClock();
    for (let index = 0; index <= 60; index += 1) clock.input(s(index), `section-${index}`);
    const first = clock.take();
    const second = clock.take();
    expect(first).toHaveLength(50);
    expect(second).toHaveLength(10);
    expect(new Set([...first, ...second].map(({ section }) => section)).size).toBe(60);
  });
});
