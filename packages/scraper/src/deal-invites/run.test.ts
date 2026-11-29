import { describe, expect, it } from "bun:test";
import { DEFAULT_DEAL_INVITE_CONFIG } from "./config.ts";
import {
	DryRunProvider,
	type EmailProvider,
	type FileWriter,
} from "./provider.ts";
import { runDealInvites } from "./run.ts";
import { TEMPLATE_VERSION } from "./template.ts";
import {
	CAMPAIGN_ID,
	campaign12,
	contact,
	fakeLinks,
	MemoryStore,
} from "./test-fixtures.ts";

const NOW = new Date("2026-11-29T08:30:00.000Z");

class MemoryFiles implements FileWriter {
	dirs: string[] = [];
	files = new Map<string, string>();

	mkdir(dir: string) {
		this.dirs.push(dir);
		return Promise.resolve();
	}

	writeFile(path: string, content: string) {
		this.files.set(path, content);
		return Promise.resolve();
	}
}

function setup(contactCount: number) {
	const store = new MemoryStore(NOW);
	store.campaigns.push(campaign12());
	for (let i = 0; i < contactCount; i++) {
		store.contacts.push(contact(`m${String(i).padStart(3, "0")}.io`));
	}
	const files = new MemoryFiles();
	const provider = new DryRunProvider("/out", files);
	return { store, files, provider };
}

function run(
	store: MemoryStore,
	provider: EmailProvider,
	extra: Partial<Parameters<typeof runDealInvites>[0]> = {}
) {
	return runDealInvites({
		campaignSlug: "12-12-2026",
		kind: "invite",
		now: NOW,
		links: fakeLinks,
		provider,
		store,
		...extra,
	});
}

describe("runDealInvites", () => {
	it("refuses any provider that is not a dry run, before reading", async () => {
		const { store } = setup(1);
		let sent = 0;
		const real: EmailProvider = {
			dryRun: false,
			name: "real",
			send: () => {
				sent++;
				return Promise.resolve("id");
			},
		};
		await expect(run(store, real)).rejects.toThrow("no send path");
		expect(sent).toBe(0);
		expect(store.emails).toHaveLength(0);
	});

	it("refuses an unknown or closed campaign", async () => {
		const { store, provider } = setup(1);
		await expect(
			run(store, provider, { campaignSlug: "nope" })
		).rejects.toThrow("No campaign");
		store.campaigns[0] = campaign12({ status: "closed" });
		await expect(run(store, provider)).rejects.toThrow("closed");
	});

	it("writes a dry-run row and a JSON file per planned email", async () => {
		const { store, files, provider } = setup(2);
		const result = await run(store, provider);
		expect(result).toMatchObject({
			eligible: 2,
			planned: 2,
			capped: 0,
			failed: 0,
			dailyCap: 50,
			sentToday: 0,
		});
		expect(store.emails.map((e) => e.status)).toEqual(["dry-run", "dry-run"]);
		const row = store.emails[0];
		expect(row).toMatchObject({
			campaignId: CAMPAIGN_ID,
			kind: "invite",
			provider: "dry-run",
			templateVersion: TEMPLATE_VERSION,
			to: "hello@m000.io",
			subject:
				"<ADV> List your 12.12 deal on Update Night (Singapore and Malaysia)",
			providerId: "dry-run:row0.json",
		});
		expect(files.dirs).toEqual(["/out"]);
		const written = JSON.parse(
			[...files.files.entries()].find(([path]) =>
				path.endsWith("row0.json")
			)?.[1] ?? "{}"
		);
		expect(written).toMatchObject({
			outboundEmailId: "row0",
			from: DEFAULT_DEAL_INVITE_CONFIG.from,
			to: "hello@m000.io",
			campaignSlug: "12-12-2026",
		});
		expect(written.text).toContain("https://form.test/12-12-2026/");
	});

	it("caps at the ramp cap and counts today's real emails of every campaign", async () => {
		const { store, provider } = setup(60);
		// 10 sent today for another campaign, 3 failed (not counted), and
		// dry-run rows of an earlier dry run (not counted either).
		for (let i = 0; i < 10; i++) {
			store.seedEmail("x", "sent", new Date("2026-11-29T01:00:00.000Z"), {
				campaignId: "other",
			});
		}
		for (let i = 0; i < 3; i++) {
			store.seedEmail("x", "failed", new Date("2026-11-29T02:00:00.000Z"));
		}
		store.seedEmail("y", "dry-run", new Date("2026-11-29T03:00:00.000Z"));
		// Yesterday's emails do not count against today.
		store.seedEmail("z", "sent", new Date("2026-11-28T23:59:59.000Z"), {
			campaignId: "other",
		});
		const result = await run(store, provider);
		expect(result.sentToday).toBe(10);
		expect(result.dailyCap).toBe(50);
		expect(result.planned).toBe(40);
		expect(result.capped).toBe(20);
		expect(result.eligible).toBe(60);
	});

	it("uses the full cap from the 8th day of the campaign's sending", async () => {
		const { store, provider } = setup(250);
		store.seedEmail("old", "sent", new Date("2026-11-21T10:00:00.000Z"));
		const result = await run(store, provider);
		expect(result.dailyCap).toBe(200);
		expect(result.planned).toBe(200);
		expect(result.capped).toBe(50);
	});

	it("plans nothing once today's cap is used", async () => {
		const { store, files, provider } = setup(5);
		for (let i = 0; i < 50; i++) {
			store.seedEmail(`s${i}`, "queued", new Date("2026-11-29T00:00:00.000Z"));
		}
		const result = await run(store, provider);
		expect(result.planned).toBe(0);
		expect(result.capped).toBe(5);
		expect(files.files.size).toBe(0);
	});

	it("does not invite twice but a dry run does not count as an invite", async () => {
		const { store, provider } = setup(3);
		const [a, b] = store.contacts;
		store.seedEmail(a?._id ?? "", "sent", new Date("2026-11-20T00:00:00.000Z"));
		store.seedEmail(
			b?._id ?? "",
			"dry-run",
			new Date("2026-11-20T00:00:00.000Z")
		);
		const result = await run(store, provider);
		expect(result.eligible).toBe(2);
		expect(result.skipped).toEqual({ "already invited": 1 });
	});

	it("reminds invited contacts without a deal, once", async () => {
		const { store, provider } = setup(3);
		const [a, b, c] = store.contacts;
		const at = new Date("2026-11-20T00:00:00.000Z");
		store.seedEmail(a?._id ?? "", "sent", at);
		store.seedEmail(b?._id ?? "", "sent", at);
		store.seedEmail(b?._id ?? "", "sent", at, { kind: "reminder" });
		store.seedEmail(c?._id ?? "", "sent", at);
		store.deals.push({
			campaignId: CAMPAIGN_ID,
			merchantUrl: c?.merchantUrl ?? "",
			status: "published",
			source: "admin",
			rejected: false,
		});
		const result = await run(store, provider, { kind: "reminder" });
		expect(result.planned).toBe(1);
		expect(result.skipped).toEqual({ "already reminded": 1, "has a deal": 1 });
		const reminder = store.emails.at(-1);
		expect(reminder?.kind).toBe("reminder");
		expect(reminder?.merchantContactId).toBe(a?._id ?? "");
		expect(reminder?.subject.startsWith("<ADV> Reminder:")).toBe(true);
	});

	it("stops the campaign past the bounce limit and records why", async () => {
		const { store, files, provider } = setup(5);
		const at = new Date("2026-11-20T00:00:00.000Z");
		for (let i = 0; i < 18; i++) {
			store.seedEmail(`s${i}`, "sent", at);
		}
		store.seedEmail("b1", "bounced", at);
		store.seedEmail("b2", "bounced", at);
		const result = await run(store, provider);
		expect(result.stopped).toBe("bounce rate 10% (2 of 20) passed 5%");
		expect(result.planned).toBe(0);
		expect(files.files.size).toBe(0);
		expect(store.campaigns[0]?.sendingStopAt).toEqual(NOW);
		expect(store.campaigns[0]?.sendingStopReason).toBe(result.stopped);
	});

	it("does not judge the rate below 20 delivered emails", async () => {
		const { store, provider } = setup(1);
		const at = new Date("2026-11-20T00:00:00.000Z");
		store.seedEmail("b1", "bounced", at);
		store.seedEmail("b2", "bounced", at);
		const result = await run(store, provider);
		expect(result.stopped).toBeUndefined();
		expect(result.planned).toBe(1);
	});

	it("refuses a campaign that is already stopped and keeps its reason", async () => {
		const { store, provider } = setup(3);
		store.campaigns[0] = campaign12({
			sendingStopAt: new Date("2026-11-25T00:00:00.000Z"),
			sendingStopReason: "complaint rate 0.5% (1 of 200) passed 0.1%",
		});
		const result = await run(store, provider);
		expect(result.stopped).toBe("complaint rate 0.5% (1 of 200) passed 0.1%");
		expect(result.planned).toBe(0);
		expect(store.emails).toHaveLength(0);
		expect(store.campaigns[0]?.sendingStopAt).toEqual(
			new Date("2026-11-25T00:00:00.000Z")
		);
	});

	it("marks a row failed when the provider throws, and goes on", async () => {
		const { store } = setup(2);
		let calls = 0;
		const flaky: EmailProvider = {
			dryRun: true,
			name: "dry-run",
			send: () => {
				calls++;
				return calls === 1
					? Promise.reject(new Error("disk full"))
					: Promise.resolve("ok");
			},
		};
		const result = await run(store, flaky);
		expect(result.planned).toBe(2);
		expect(result.failed).toBe(1);
		expect(store.emails[0]).toMatchObject({
			status: "failed",
			error: "disk full",
		});
		expect(store.emails[1]).toMatchObject({
			status: "dry-run",
			providerId: "ok",
		});
	});
});

describe("DryRunProvider", () => {
	it("refuses an id that is not safe as a file name", async () => {
		const files = new MemoryFiles();
		const provider = new DryRunProvider("/out", files);
		await expect(
			provider.send({
				outboundEmailId: "../escape",
				campaignSlug: "c",
				kind: "invite",
				from: "f",
				to: "t",
				subject: "s",
				text: "t",
				html: "h",
				templateVersion: "v",
			})
		).rejects.toThrow("Unsafe");
		expect(files.files.size).toBe(0);
	});
});
