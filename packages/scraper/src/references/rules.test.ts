import { describe, expect, test } from "bun:test";
import { AutoConfigError } from "../auto/config.ts";
import { FIRST_TICK_MS, TICK_MS } from "../auto/scheduler.ts";
import { loadReferenceSettings } from "./config.ts";
import { toolLinks } from "./link-rules.ts";
import { startReferenceImportScheduler } from "./scheduler.ts";

describe("settings of the reference import", () => {
	test("it is off, with small limits, when nothing is set", () => {
		expect(loadReferenceSettings({})).toEqual({
			enabled: false,
			intervalHours: 4,
			limit: 20,
		});
	});

	test("set values are read", () => {
		expect(
			loadReferenceSettings({
				REFERENCE_IMPORT_ENABLED: "true",
				REFERENCE_IMPORT_INTERVAL_HOURS: "12",
				REFERENCE_IMPORT_LIMIT: "200",
			})
		).toEqual({ enabled: true, intervalHours: 12, limit: 200 });
	});

	test.each([
		["REFERENCE_IMPORT_ENABLED", "yes"],
		["REFERENCE_IMPORT_LIMIT", "0"],
		["REFERENCE_IMPORT_LIMIT", "201"],
		["REFERENCE_IMPORT_LIMIT", "1.5"],
		["REFERENCE_IMPORT_INTERVAL_HOURS", "169"],
	])("%s=%s is refused", (name, value) => {
		expect(() => loadReferenceSettings({ [name]: value })).toThrow(
			AutoConfigError
		);
	});
});

describe("links that may be tools", () => {
	test("one tool is kept once, whatever its spelling", () => {
		expect(
			toolLinks([
				"https://www.acme.dev/?utm_source=post",
				"http://acme.dev",
				"https://github.com/Acme/CLI.git",
				"https://github.com/acme/kit/tree/main/packages/ui",
			])
		).toEqual([
			"https://acme.dev",
			"https://github.com/acme/cli",
			"https://github.com/acme/kit/tree/main/packages/ui",
		]);
	});

	test.each([
		"https://x.com/acme/status/1",
		"https://youtu.be/abcdefghijk",
		"https://docs.google.com/document/d/1",
		"https://bit.ly/abc",
		"https://gist.github.com/acme/1",
		"https://github.com/acme",
		"https://github.com/acme/cli/issues/4",
		"https://github.com/acme/cli/blob/main/src/a.ts",
		"https://updatenight.com/tools/acme",
		"https://acme.dev/shot.png",
		"http://localhost:3000/app",
		"http://192.168.0.4/admin",
		"http://nas.local",
		"https://acme.dev:8443/app",
		"https://acme.dev/join?invite=abc",
		"https://acme.dev/file?access_token=abc",
	])("%s is not read", (url) => {
		expect(toolLinks([url])).toEqual([]);
	});
});

describe("scheduler of the reference import", () => {
	function clock() {
		const set: Array<{ ms: number; work: () => void }> = [];
		const lines: string[] = [];
		return {
			clearTimer: () => undefined,
			lines,
			log: (line: string) => {
				lines.push(line);
			},
			set,
			setTimer: (work: () => void, ms: number) => {
				set.push({ ms, work });
				return {};
			},
		};
	}

	test("stays off unless enabled, and logs a wrong setting", () => {
		const deps = { ...clock(), runIfDue: () => Promise.resolve(true) };
		expect(startReferenceImportScheduler({}, deps)).toBeNull();
		expect(
			startReferenceImportScheduler({ REFERENCE_IMPORT_ENABLED: "yes" }, deps)
		).toBeNull();
		expect(deps.lines).toHaveLength(1);
		expect(deps.lines[0]).toContain("REFERENCE_IMPORT_ENABLED");
		expect(deps.set).toHaveLength(0);
	});

	test("looks after start, then every tick, and survives a failed look", async () => {
		const limits: number[] = [];
		const deps = {
			...clock(),
			runIfDue: ({ limit }: { limit: number }) => {
				limits.push(limit);
				return Promise.reject(new Error("database down"));
			},
		};
		const scheduler = startReferenceImportScheduler(
			{ REFERENCE_IMPORT_ENABLED: "true", REFERENCE_IMPORT_LIMIT: "5" },
			deps
		);
		expect(deps.set[0]?.ms).toBe(FIRST_TICK_MS);
		deps.set[0]?.work();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(limits).toEqual([5]);
		expect(deps.lines).toContain("database down");
		expect(deps.set[1]?.ms).toBe(TICK_MS);
		scheduler?.stop();
	});
});
