import { describe, expect, it } from "bun:test";

import { createContentTimestampReader } from "./content-timestamps";

describe("createContentTimestampReader", () => {
  it("parses the Git date", async () => {
    const read = createContentTimestampReader(
      async () => "2026-12-01T10:00:00+08:00\n",
    );
    expect((await read("a.mdx"))?.toISOString()).toBe(
      "2026-12-01T02:00:00.000Z",
    );
  });

  it("gives no date without history, on a bad date or on a failed lookup", async () => {
    expect(await createContentTimestampReader(async () => "")("a.mdx")).toBe(
      null,
    );
    expect(
      await createContentTimestampReader(async () => "not a date")("a.mdx"),
    ).toBe(null);
    expect(
      await createContentTimestampReader(async () => {
        throw new Error("git missing");
      })("a.mdx"),
    ).toBe(null);
  });

  it("runs at most the given number of lookups at once", async () => {
    let running = 0;
    let peak = 0;
    const read = createContentTimestampReader(async () => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return "2026-12-01T00:00:00Z";
    }, 2);
    await Promise.all(["a", "b", "c", "d", "e"].map((file) => read(file)));
    expect(peak).toBe(2);
  });
});
