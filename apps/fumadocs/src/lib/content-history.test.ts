import { afterAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  createDateLookup,
  hasFullHistory,
  MANIFEST_FILE,
  manifestKey,
  staleEntries,
} from "./content-history";

// The same rule as removeTempFolder in @updatenight/config (testing/temp-folder):
// the docs app does not depend on that package, and adding it would change the
// lockfile, so this test keeps a local copy. It deletes the folder only when
// the path is not empty, lies inside the temp folder and is not the current
// folder or one of its parents; otherwise it throws and deletes nothing.
function isSameOrInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return !(
    rel === ".." ||
    rel.startsWith(`..${path.sep}`) ||
    path.isAbsolute(rel)
  );
}

function removeTempFolder(folder: string): void {
  const target = path.resolve(folder);
  const temp = path.resolve(tmpdir());
  if (
    folder.trim() === "" ||
    target === temp ||
    !isSameOrInside(temp, target) ||
    isSameOrInside(target, process.cwd())
  ) {
    throw new Error(`Refusing to delete ${JSON.stringify(folder)}.`);
  }
  rmSync(target, { recursive: true, force: true });
}

const copyDir = mkdtempSync(path.join(tmpdir(), "docs-copy-"));
afterAll(() => removeTempFolder(copyDir));

describe("staleEntries", () => {
  const git = { "content/docs/a.mdx": "2026-12-01T10:00:00+08:00" };

  it("accepts a manifest date within the hook's margin", () => {
    expect(
      staleEntries(git, { "content/docs/a.mdx": "2026-12-01T02:00:40.000Z" }),
    ).toEqual([]);
  });

  it("flags an old date, a missing page and a deleted page", () => {
    expect(
      staleEntries(
        { ...git, "content/docs/new.mdx": "2026-12-02T00:00:00Z" },
        {
          "content/docs/a.mdx": "2026-11-01T00:00:00Z",
          "content/docs/gone.mdx": "2026-10-01T00:00:00Z",
        },
      ),
    ).toEqual([
      "content/docs/a.mdx",
      "content/docs/gone.mdx",
      "content/docs/new.mdx",
    ]);
  });

  it("flags a date that does not parse", () => {
    expect(staleEntries(git, { "content/docs/a.mdx": "soon" })).toEqual([
      "content/docs/a.mdx",
    ]);
  });
});

describe("a copy without Git history (the Docker build)", () => {
  mkdirSync(path.join(copyDir, "content", "docs"), { recursive: true });
  const page = path.join(copyDir, "content", "docs", "intro.mdx");
  writeFileSync(page, "# Intro\n");

  it("is not read as a full history", async () => {
    expect(await hasFullHistory(copyDir)).toBe(false);
  });

  it("keys pages with forward slashes", () => {
    expect(manifestKey(copyDir, page)).toBe("content/docs/intro.mdx");
  });

  it("dates a page from the manifest, and a page missing from it with nothing", async () => {
    writeFileSync(
      path.join(copyDir, MANIFEST_FILE),
      JSON.stringify({ "content/docs/intro.mdx": "2026-12-03T09:00:00Z" }),
    );
    const lookup = createDateLookup(copyDir);
    expect(await lookup(page)).toBe("2026-12-03T09:00:00Z");
    expect(await lookup(path.join(copyDir, "content", "docs", "x.mdx"))).toBe(
      "",
    );
  });
});
