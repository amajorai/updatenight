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
const BACKUPS = join(root, "scripts/ops/backup-check.sh");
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

const BACKUP_NIGHT = `2026-12-29T19:00:01+00:00 start: 185G free
2026-12-29T19:00:04+00:00 ok updatenight-mongo 11M
2026-12-29T19:00:17+00:00 ok updatenight-pg/updatenight 69M, 2 tables
2026-12-29T19:00:18+00:00 done: 82M in /backups/2026-12-29, fail=0
`;
const OFFSITE_NIGHT = `2026-12-29T19:20:01+00:00 start: /backups/2026-12-29
2026-12-29T19:20:05+00:00 ok updatenight-mongo.mongo.archive.gz.gpg 11217311 bytes
2026-12-29T19:20:13+00:00 ok updatenight-pg.updatenight.pgdump.gpg 72201400 bytes
2026-12-29T19:20:14+00:00 done: day=2026-12-29 objects=11 bytes=85131756 fail=0
`;

function backups(
	backup: string,
	offsite = OFFSITE_NIGHT,
	now = "2026-12-30T01:30:00Z"
): { code: number; output: string } {
	writeFileSync(join(dir, "backup.log"), backup);
	writeFileSync(join(dir, "offsite.log"), offsite);
	const { code, output } = run(BACKUPS, [], {
		BACKUP_LOG: join(dir, "backup.log"),
		OFFSITE_LOG: join(dir, "offsite.log"),
		BACKUP_NOW: String(Date.parse(now) / 1000),
	});
	return { code, output };
}

linux("a good night of backups is OK", () => {
	const { code, output } = backups(BACKUP_NIGHT);
	expect(output).toEndWith("\nOK\n");
	expect(code).toBe(0);
});

linux("a night without a backup is a problem", () => {
	const { code, output } = backups(
		BACKUP_NIGHT,
		OFFSITE_NIGHT,
		"2026-12-31T01:30:00Z"
	);
	expect(output).toContain("PROBLEM backup: no run ended");
	expect(output).toContain("PROBLEM off-site copy: no run ended");
	expect(code).toBe(1);
});

linux("a failed or skipped backup is a problem until a good run", () => {
	const skipped =
		"2026-12-29T19:00:01+00:00 skip: only 12G free on / (minimum 30G)\n";
	const failed = BACKUP_NIGHT.replace(
		"ok updatenight-mongo 11M",
		"FAIL updatenight-mongo"
	).replace("fail=0", "fail=1");
	for (const log of [skipped, failed]) {
		const { code, output } = backups(log);
		expect(output).toContain("PROBLEM backup: the last run failed");
		expect(code).toBe(1);
	}
	expect(backups(failed).output).toContain("FAIL updatenight-mongo");
	const again = BACKUP_NIGHT.replaceAll("T19:", "T21:");
	expect(backups(failed + again).code).toBe(0);
	expect(backups(again + skipped.replace("T19:", "T22:")).code).toBe(1);
});

linux("a database that is not in the backup is a problem", () => {
	const log = BACKUP_NIGHT.replace("updatenight-pg/updatenight", "other");
	const { code, output } = backups(log);
	expect(output).toContain(
		"PROBLEM backup: updatenight-pg/updatenight is missing"
	);
	expect(code).toBe(1);
});

linux("an off-site copy that did not start is a problem", () => {
	const { code, output } = backups(
		BACKUP_NIGHT,
		"2026-12-29T19:20:01+00:00 FAIL no dump folder /backups/2026-12-29\n"
	);
	expect(output).toContain("PROBLEM off-site copy: the last run failed");
	expect(code).toBe(1);
});
