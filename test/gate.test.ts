import { describe, expect, it } from "vitest";
import { RequestGate } from "../src/rakuten/gate.js";

describe("RequestGate", () => {
  it("runs one caller at a time and waits out the interval", async () => {
    let now = 0;
    const sleeps: number[] = [];
    const gate = new RequestGate(
      1000,
      async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
      () => now,
    );
    let active = 0;
    let maxActive = 0;
    async function work(): Promise<void> {
      await gate.schedule(async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        active -= 1;
      });
    }
    await Promise.all([work(), work(), work()]);
    expect(maxActive).toBe(1);
    expect(sleeps).toEqual([1000, 1000]);
  });
});
