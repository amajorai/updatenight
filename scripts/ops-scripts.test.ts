import { afterEach, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The server scripts against a fake docker that writes down every call. They
// need flock, /proc and GNU tools, so this runs on Linux only.

const root = fileURLToPath(new URL("../", import.meta.url));
const INGEST = join(root, "packages/scraper/job/run.sh");
const LOGS = join(root, "scripts/ops/container-logs.sh");
const linux = test.skipIf(process.platform !== "linux");

const FAKE_DOCKER = `#!/bin/bash
echo "\${*//$'\\n'/ }" >>"$FAKE_DIR/calls"
case "$1 $*" in
	"ps "*name=gone) ;;
	"ps "*) echo c1 ;;
	"image "*revision*) echo abc123 ;;
	"image "*) echo sha256:job ;;
	"pull "*) exit "\${FAKE_PULL:-0}" ;;
	"inspect "*Config.Env*)
		echo PATH=/x
		echo DATABASE_URL=mongodb://user:hidden@db/app
		echo GITHUB_TOKEN=server-token ;;
	"inspect "*) echo sha256:mongo ;;
	"run "*mongodump*) echo dump | gzip ;;
	"run "*scrape-window.ts) echo 1234 ;;
	"run "*"cli.ts all") exit "\${FAKE_ALL:-0}" ;;
	"logs "*) echo a line ;;
esac
`;

let dir = "";

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ops-scripts-"));
	mkdirSync(join(dir, "bin"));
	mkdirSync(join(dir, "scratch"));
	const docker = join(dir, "bin/docker");
	writeFileSync(docker, FAKE_DOCKER);
	chmodSync(docker, 0o755);
	writeFileSync(join(dir, "calls"), "");
	writeFileSync(
		join(dir, "config"),
		"SERVER_SERVICE=server\nMONGO_SERVICE=mongo\nNETWORK=net\nMEMORY_MB=2000\n"
	);
	memory(8000);
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

function memory(mb: number): void {
	writeFileSync(join(dir, "meminfo"), `MemAvailable: ${mb * 1024} kB\n`);
}

function run(
	script: string,
	args: string[],
	env: Record<string, string> = {}
): { calls: string[]; code: number; output: string } {
	const result = spawnSync("bash", [script, ...args], {
		env: {
			PATH: `${join(dir, "bin")}:${process.env.PATH}`,
			FAKE_DIR: dir,
			INGEST_CONFIG: join(dir, "config"),
			INGEST_SETTINGS: join(dir, "settings"),
			INGEST_STATE: join(dir, "state"),
			INGEST_MEMINFO: join(dir, "meminfo"),
			INGEST_SCRATCH: join(dir, "scratch"),
			LOGS_MEMINFO: join(dir, "meminfo"),
			LOGS_LOCK: join(dir, "logs.lock"),
			...env,
		},
		encoding: "utf8",
	});
	return {
		calls: readFileSync(join(dir, "calls"), "utf8").trim().split("\n"),
		code: result.status ?? -1,
		output: result.stdout + result.stderr,
	};
}

const containers = (calls: string[]) =>
	calls.filter((call) => call.startsWith("run "));
const lastRun = () => readFileSync(join(dir, "state/last-run"), "utf8");

linux("the ingestion job runs its steps in order, each with a limit", () => {
	const { calls, code, output } = run(INGEST, ["full"]);
	expect({ code, output }).toEqual({ code: 0, output });
	const steps = containers(calls);
	const order = [
		"mongodump",
		"--source github",
		"--source telegram",
		"scrape-window.ts",
		"cli.ts all",
		"embed.ts",
	];
	expect(steps).toHaveLength(order.length);
	for (const [index, name] of order.entries()) {
		const limit = index === 0 ? "512m" : "2000m";
		expect(steps[index]).toContain(name);
		expect(steps[index]).toContain(`--memory ${limit} --memory-swap ${limit}`);
	}
	expect(steps[1]).toContain("-e GITHUB_TOKEN= ");
	expect(lastRun()).toContain("rc=0");
	expect(readdirSync(join(dir, "state/backups"))).toHaveLength(1);
});

linux("the ingestion job shows no setting and leaves no settings file", () => {
	const { calls, output } = run(INGEST, ["full"]);
	expect(calls.join("\n") + output).not.toContain("hidden");
	expect(calls.join("\n") + output).not.toContain("server-token");
	expect(readdirSync(join(dir, "scratch"))).toEqual([]);
});

linux("the ingestion job skips when the memory is not free", () => {
	memory(3000);
	const { calls, code } = run(INGEST, ["full"]);
	expect(code).toBe(75);
	expect(containers(calls)).toEqual([]);
	expect(lastRun()).toContain("skipped");
});

linux("the ingestion job needs a measured limit", () => {
	writeFileSync(
		join(dir, "config"),
		"SERVER_SERVICE=server\nMONGO_SERVICE=mongo\nNETWORK=net\nMEMORY_MB=\n"
	);
	const { code, output } = run(INGEST, ["check"]);
	expect(code).toBe(1);
	expect(output).toContain("MEMORY_MB is not set");
});

linux("an AI limit waits for the next run, an error fails the run", () => {
	expect(run(INGEST, ["full"], { FAKE_ALL: "2" }).code).toBe(2);
	expect(run(INGEST, ["full"], { FAKE_ALL: "1" }).code).toBe(1);
	expect(lastRun()).toContain("exit 1");
});

linux("the ingestion job uses its last image when a pull fails", () => {
	const { code, output } = run(INGEST, ["ingest"], { FAKE_PULL: "1" });
	expect(code).toBe(0);
	expect(output).toContain("using the last one");
});

linux("one bulk command runs by hand in the same limits", () => {
	const { calls, code } = run(INGEST, [
		"bulk",
		"replace-cards",
		"--limit",
		"5",
	]);
	expect(code).toBe(0);
	const steps = containers(calls);
	expect(steps).toHaveLength(1);
	expect(steps[0]).toContain("--memory 2000m --memory-swap 2000m");
	expect(steps[0]).toEndWith("cli.ts replace-cards --limit 5");
	expect(run(INGEST, ["bulk"]).code).toBe(64);
});

linux("a log read is always short", () => {
	const { calls, code } = run(LOGS, ["server"]);
	expect(code).toBe(0);
	expect(calls.at(-1)).toBe("logs --timestamps --since 10m --tail 200 c1");
});

linux("a log read refuses what Docker would read as the whole log", () => {
	for (const args of [
		[],
		["server", "10", "all"],
		["server", "10", "-1"],
		["server", "10", "50000"],
		["server", "600"],
		["--tail=all"],
	]) {
		expect({ args, code: run(LOGS, args).code }).toEqual({ args, code: 64 });
	}
	memory(500);
	const { calls, code } = run(LOGS, ["server"]);
	expect(code).toBe(1);
	expect(calls.some((call) => call.startsWith("logs "))).toBe(false);
});
