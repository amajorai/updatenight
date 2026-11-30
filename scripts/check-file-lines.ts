#!/usr/bin/env bun
/**
 * Keeps every file in the repo under MAX_LINES lines.
 *
 * Default: checks the staged version of each staged file (pre-commit hook).
 *   bun scripts/check-file-lines.ts
 * Every tracked file in the working tree:
 *   bun scripts/check-file-lines.ts --all
 * Rewrite the baseline from the working tree (only to lower counts or drop
 * entries after a file was split; never to let a file grow):
 *   bun scripts/check-file-lines.ts --update-baseline
 *
 * Files that were already over the limit when the rule came in are listed in
 * scripts/file-lines-baseline.json with their line count then. They may shrink
 * but never grow. New files and files not in the baseline must stay under the
 * limit. Lock files and generated files are exempt.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MAX_LINES = 499; // "under 500 lines"
const ROOT = gitText(["rev-parse", "--show-toplevel"]).trim();
const BASELINE_PATH = join(ROOT, "scripts/file-lines-baseline.json");
const BASELINE_REL = "scripts/file-lines-baseline.json";

const EXEMPT: RegExp[] = [
  /(^|\/)(bun\.lockb?|Cargo\.lock|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/,
  /\.gen\.[cm]?[jt]sx?$/,
  /\.min\.(js|css)$/,
  /\.snap$/,
];

function gitRaw(args: string[]): Uint8Array {
  const r = Bun.spawnSync(["git", ...args], { cwd: ROOT ?? process.cwd() });
  if (r.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${r.stderr.toString()}`);
  }
  return r.stdout;
}

function gitText(args: string[]): string {
  const r = Bun.spawnSync(["git", ...args]);
  if (r.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${r.stderr.toString()}`);
  }
  return r.stdout.toString();
}

function isBinary(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, 8000);
  for (let i = 0; i < n; i++) {
    if (bytes[i] === 0) {
      return true;
    }
  }
  return false;
}

/** Same count as `wc -l`, plus one for a last line without a newline. */
function countLines(bytes: Uint8Array): number {
  let lines = 0;
  for (const b of bytes) {
    if (b === 10) {
      lines++;
    }
  }
  if (bytes.length > 0 && bytes.at(-1) !== 10) {
    lines++;
  }
  return lines;
}

function isExempt(path: string): boolean {
  return path === BASELINE_REL || EXEMPT.some((re) => re.test(path));
}

function splitZ(out: string): string[] {
  return out.split("\0").filter(Boolean);
}

function loadBaseline(): Record<string, number> {
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  } catch {
    return {};
  }
}

type Count = { path: string; lines: number };

function countStaged(): Count[] {
  const paths = splitZ(
    gitText(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"])
  );
  const counts: Count[] = [];
  for (const path of paths) {
    if (isExempt(path)) {
      continue;
    }
    const bytes = gitRaw(["show", `:${path}`]);
    if (!isBinary(bytes)) {
      counts.push({ path, lines: countLines(bytes) });
    }
  }
  return counts;
}

function countTracked(): Count[] {
  const paths = splitZ(gitText(["ls-files", "-z"]));
  const counts: Count[] = [];
  for (const path of paths) {
    if (isExempt(path)) {
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = readFileSync(join(ROOT, path));
    } catch {
      continue; // deleted in the working tree
    }
    if (!isBinary(bytes)) {
      counts.push({ path, lines: countLines(bytes) });
    }
  }
  return counts;
}

function updateBaseline(): void {
  const old = loadBaseline();
  const next: Record<string, number> = {};
  const grown: string[] = [];
  for (const { path, lines } of countTracked()) {
    if (lines <= MAX_LINES) {
      continue;
    }
    const before = old[path];
    if (before !== undefined && lines > before) {
      grown.push(`${path} (${before} -> ${lines})`);
      next[path] = before;
    } else if (before === undefined && Object.keys(old).length > 0) {
      grown.push(`${path} (new, ${lines})`);
    } else {
      next[path] = lines;
    }
  }
  const sorted = Object.fromEntries(
    Object.entries(next).sort(([a], [b]) => a.localeCompare(b))
  );
  writeFileSync(BASELINE_PATH, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(
    `Baseline written: ${Object.keys(sorted).length} files at 500 lines or more.`
  );
  if (grown.length > 0) {
    console.error(
      `Not added to the baseline, split these files instead:\n  ${grown.join("\n  ")}`
    );
    process.exit(1);
  }
}

function check(counts: Count[]): void {
  const baseline = loadBaseline();
  const failures: string[] = [];
  const shrunk: string[] = [];
  for (const { path, lines } of counts) {
    const allowed = baseline[path];
    if (allowed === undefined) {
      if (lines > MAX_LINES) {
        failures.push(`${path}: ${lines} lines, must be under 500`);
      }
    } else if (lines > allowed) {
      failures.push(
        `${path}: ${lines} lines, was ${allowed} (over the limit already, it may only shrink)`
      );
    } else if (lines < allowed) {
      shrunk.push(path);
    }
  }
  if (shrunk.length > 0) {
    console.log(
      `Smaller than in the baseline (run "bun run check:lines:baseline" to lock it in): ${shrunk.join(", ")}`
    );
  }
  if (failures.length > 0) {
    console.error(
      `Files must stay under 500 lines. Split these before committing:\n  ${failures.join("\n  ")}`
    );
    process.exit(1);
  }
}

const args = new Set(process.argv.slice(2));
if (args.has("--update-baseline")) {
  updateBaseline();
} else if (args.has("--all")) {
  check(countTracked());
} else {
  check(countStaged());
}
