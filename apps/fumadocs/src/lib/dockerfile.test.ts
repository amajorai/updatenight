import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const appDir = path.resolve(import.meta.dir, "../..");
const dockerfile = readFileSync(path.join(appDir, "Dockerfile"), "utf8");

describe("docs Dockerfile", () => {
  // next build leaves public/ out of .next/standalone, so the image must copy
  // it next to server.js. Without it every /images/... page picture is a 404.
  it("ships public/ next to the standalone server", () => {
    expect(existsSync(path.join(appDir, "public"))).toBe(true);
    expect(dockerfile).toMatch(
      /^COPY --from=builder\b.*\/app\/apps\/fumadocs\/public \.\/apps\/fumadocs\/public$/m,
    );
  });
});
