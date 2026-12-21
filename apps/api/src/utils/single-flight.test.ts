import { describe, expect, it } from "vite-plus/test";
import { deferred } from "@/testing/deferred.ts";
import { SingleFlight } from "./single-flight.ts";

describe("SingleFlight", () => {
  it("runs one load for concurrent calls with the same key", async () => {
    const flight = new SingleFlight<number>();
    const gate = deferred<number>();
    let loads = 0;
    let joined = 0;
    const load = () => {
      loads += 1;
      return gate.promise;
    };
    const calls = Array.from({ length: 10 }, () => flight.run("a", load, () => (joined += 1)));
    const other = flight.run("b", async () => 2);
    expect(await other).toBe(2);
    gate.resolve(1);

    expect(await Promise.all(calls)).toEqual(Array.from({ length: 10 }, () => 1));
    expect(loads).toBe(1);
    expect(joined).toBe(9);
  });

  it("keeps nothing once a load settles", async () => {
    const flight = new SingleFlight<number>();
    let loads = 0;
    const load = async () => (loads += 1);
    expect(await flight.run("a", load)).toBe(1);
    expect(await flight.run("a", load)).toBe(2);
  });

  it.each([
    ["rejects", () => Promise.reject(new Error("store down"))],
    [
      "throws before returning a promise",
      () => {
        throw new Error("store down");
      },
    ],
  ])("fails every waiting caller when the load %s, then loads again", async (_name, fail) => {
    const flight = new SingleFlight<string>();
    const failed = await Promise.allSettled([flight.run("a", fail), flight.run("a", fail)]);
    expect(failed.map((outcome) => outcome.status)).toEqual(["rejected", "rejected"]);
    await expect(flight.run("a", async () => "recovered")).resolves.toBe("recovered");
  });
});
