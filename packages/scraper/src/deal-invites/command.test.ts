import { describe, expect, it } from "bun:test";
import { join } from "node:path";
import {
	defaultOutDir,
	dryRunLinks,
	formatRunResult,
	isLocalMongoUrl,
	LOCAL_MONGO_PORT,
	mongoHostPorts,
	mongoHosts,
	parseDealInviteArgs,
} from "./command.ts";
import { campaign12, contact } from "./test-fixtures.ts";

describe("local database guard", () => {
	it("reads the hosts of mongodb URLs", () => {
		expect(mongoHosts("mongodb://localhost:27018/updatenight")).toEqual([
			"localhost",
		]);
		expect(
			mongoHosts("mongodb://user:p%40ss@127.0.0.1:27018,[::1]:27018/db?x=1")
		).toEqual(["127.0.0.1", "[::1]"]);
		expect(mongoHosts("postgres://localhost/db")).toEqual([]);
	});

	it("allows only URLs whose every host is this machine", () => {
		expect(isLocalMongoUrl("mongodb://localhost:27018/updatenight")).toBe(true);
		expect(isLocalMongoUrl("mongodb://127.0.0.1:27018")).toBe(true);
		expect(
			isLocalMongoUrl("mongodb+srv://u:p@cluster0.example.net/updatenight")
		).toBe(false);
		expect(
			isLocalMongoUrl("mongodb://localhost:27018,db.example.net:27017")
		).toBe(false);
		expect(isLocalMongoUrl("mongodb://localhost.example.net/db")).toBe(false);
		expect(isLocalMongoUrl("")).toBe(false);
	});

	it("reads the port of every host", () => {
		expect(mongoHostPorts("mongodb://localhost:27018/updatenight")).toEqual([
			{ host: "localhost", port: "27018" },
		]);
		expect(
			mongoHostPorts("mongodb://user:p%40ss@127.0.0.1:27018,[::1]:27017/db")
		).toEqual([
			{ host: "127.0.0.1", port: "27018" },
			{ host: "[::1]", port: "27017" },
		]);
		expect(mongoHostPorts("mongodb://localhost/db")).toEqual([
			{ host: "localhost", port: "" },
		]);
		expect(mongoHostPorts("mongodb://[::1]/db")).toEqual([
			{ host: "[::1]", port: "" },
		]);
	});

	it("accepts only port 27018 on this machine", () => {
		expect(LOCAL_MONGO_PORT).toBe("27018");
		for (const url of [
			"mongodb://localhost:27018/updatenight",
			"mongodb://127.0.0.1:27018/updatenight?directConnection=true",
			"mongodb://[::1]:27018/updatenight",
			"mongodb://user:secret@localhost:27018/updatenight",
			"mongodb://localhost:27018,127.0.0.1:27018/updatenight",
		]) {
			expect(isLocalMongoUrl(url)).toBe(true);
		}
	});

	it("refuses port 27017, a missing port and every other port", () => {
		for (const url of [
			// The dev data that is shipped to production lives on 27017.
			"mongodb://localhost:27017/updatenight",
			"mongodb://127.0.0.1:27017/updatenight",
			"mongodb://[::1]:27017/updatenight",
			// No port means the default port, 27017.
			"mongodb://localhost/updatenight",
			"mongodb://localhost",
			"mongodb://[::1]/updatenight",
			"mongodb://localhost:/updatenight",
			// One host on the right port does not carry another one.
			"mongodb://localhost:27018,localhost:27017/updatenight",
			"mongodb://localhost:27018,localhost/updatenight",
			// Near misses of the port.
			"mongodb://localhost:270180/updatenight",
			"mongodb://localhost:2701/updatenight",
			"mongodb://localhost:027018/updatenight",
			"mongodb://localhost:27019/updatenight",
			// The right port in the wrong place.
			"mongodb://localhost:27017/updatenight?port=27018",
			"mongodb://localhost:27018@localhost:27017/updatenight",
			"mongodb://localhost:27018@db.example.net:27018/updatenight",
			"mongodb://db.example.net:27018/updatenight",
			// An SRV URL names no port: its hosts come from DNS.
			"mongodb+srv://localhost/updatenight",
			"mongodb+srv://localhost:27018/updatenight",
			"postgres://localhost:27018/updatenight",
		]) {
			expect(isLocalMongoUrl(url)).toBe(false);
		}
	});
});

describe("dry-run command output", () => {
	it("puts the files outside the repo by default", () => {
		expect(
			defaultOutDir("12-12-2026", new Date("2026-11-29T08:30:00.000Z"), "/tmp")
		).toBe(
			join(
				"/tmp",
				"updatenight-deal-invites",
				"12-12-2026-2026-11-29T08-30-00-000Z"
			)
		);
	});

	it("prints counts and skips by reason", () => {
		expect(
			formatRunResult({
				eligible: 7,
				planned: 5,
				plannedByRoute: { optin: 5, cold: 0 },
				capped: 1,
				withdrawn: 1,
				failed: 0,
				dailyCap: 50,
				sentToday: 44,
				unanswered: 0,
				skipped: { "opted out": 3, "no consent, cold path off": 1 },
			})
		).toEqual([
			"deal-invites (dry run): eligible 7, planned 5 (optin 5, cold 0), capped 1, withdrawn 1, failed 0, no answer 0, daily cap 50, counted today 44",
			"deal-invites: skipped opted out 3, no consent, cold path off 1",
		]);
	});

	it("says when the campaign is stopped", () => {
		const lines = formatRunResult({
			eligible: 0,
			planned: 0,
			plannedByRoute: { optin: 0, cold: 0 },
			capped: 0,
			withdrawn: 0,
			failed: 0,
			dailyCap: 0,
			sentToday: 0,
			unanswered: 0,
			skipped: {},
			stopped: "bounce rate 10% (2 of 20) passed 5%",
		});
		expect(lines[0]).toBe(
			"deal-invites: campaign stopped: bounce rate 10% (2 of 20) passed 5%"
		);
		expect(lines.at(-1)).toBe("deal-invites: skipped none");
	});

	it("uses clearly fake links until the send path brings signed ones", async () => {
		const c = contact("a.io");
		const links = await dryRunLinks("https://updatenight.com/")(
			c,
			campaign12()
		);
		expect(links.formUrl).toStartWith(
			"https://updatenight.com/deals/submit?campaign="
		);
		expect(links.formUrl).toContain("token=DRY-RUN-");
		expect(links.unsubscribeUrl).toStartWith(
			"https://updatenight.com/deals/unsubscribe?token=DRY-RUN-"
		);
		expect(() => dryRunLinks("http://updatenight.com")).toThrow(
			"DEALS_PUBLIC_SITE_URL"
		);
	});
});

describe("parseDealInviteArgs", () => {
	it("reads campaign, kind and out, and accepts --dry-run", () => {
		expect(
			parseDealInviteArgs([
				"--campaign",
				"12-12-2026",
				"--kind",
				"reminder",
				"--dry-run",
				"--out",
				"/tmp/x",
			])
		).toEqual({ campaign: "12-12-2026", kind: "reminder", out: "/tmp/x" });
	});

	it("needs a campaign and a valid kind", () => {
		expect(() => parseDealInviteArgs(["--kind", "invite"])).toThrow(
			"--campaign"
		);
		expect(() => parseDealInviteArgs(["--campaign", "bfcm-2027"])).toThrow(
			"--kind"
		);
		expect(() =>
			parseDealInviteArgs(["--campaign", "bfcm-2027", "--kind", "blast"])
		).toThrow("invite or reminder");
		expect(() =>
			parseDealInviteArgs(["--campaign", "../x", "--kind", "invite"])
		).toThrow("campaign slug");
	});

	it("refuses options it does not know, such as a send flag", () => {
		expect(() =>
			parseDealInviteArgs(["--campaign", "x", "--kind", "invite", "--send"])
		).toThrow("Unknown deal-invites option --send");
	});
});
