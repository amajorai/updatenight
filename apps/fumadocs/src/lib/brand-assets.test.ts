import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * The docs show the web app's logo and icons (app/layout.tsx and the shell
 * in components/shell). They are copies, as each site serves its own
 * public/; this keeps the copies from drifting when the app's change.
 */
const DOCS_PUBLIC = join(import.meta.dir, "../../public");
const APP_PUBLIC = join(import.meta.dir, "../../../web/public");

const SHARED = [
  "apple-touch-icon.png",
  "favicon-96x96.png",
  "favicon.ico",
  "favicon.svg",
  "logo.svg",
];

describe("brand assets", () => {
  for (const name of SHARED) {
    test(`${name} matches the web app's`, () => {
      const docs = readFileSync(join(DOCS_PUBLIC, name));
      const app = readFileSync(join(APP_PUBLIC, name));
      expect(docs.equals(app)).toBe(true);
    });
  }
});
