/**
 * The "Picked for you" block inside a whole send run: who gets it, that
 * its links are tracked, that a failed profile read only costs that reader
 * the block, and that the daily rules stay as they are.
 */
import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import { verifyNewsletterToken } from "@updatenight/db/newsletter-tokens";
import type { NewsletterKind } from "@updatenight/types/newsletter";
import { runIssueSend, type SendLoopDeps } from "./send-loop.ts";
import { MemoryPicksStore, profileOf } from "./send-picks.fixtures.ts";
import {
	KEYS,
	KeyedProvider,
	MemorySendStore,
	SETTINGS,
	TestClock,
} from "./send-store.fixtures.ts";
import { topicsPageUrl } from "./template-props.ts";

const BLOCK_TITLE = "Picked for you";
/** The plain text shows section titles in capitals. */
const TEXT_TITLE = BLOCK_TITLE.toUpperCase();
const LINK_TOKEN_RE = /\/api\/newsletter\/c\/([^"\s<>]+)/g;

function setup(kind: NewsletterKind = "weekly") {
	const store = new MemorySendStore();
	const issue = store.addIssue(kind, "sending");
	const picks = new MemoryPicksStore(store);
	const provider = new KeyedProvider();
	const clock = new TestClock();
	const logs: string[] = [];
	const deps: SendLoopDeps = {
		store,
		provider,
		keys: KEYS,
		settings: SETTINGS,
		clock: clock.now,
		sleep: clock.sleep,
		log: (line) => logs.push(line),
		picks,
	};
	return { deps, issue, logs, picks, provider, store };
}

/** The email the provider got for a reader. */
function emailOf(
	setupResult: ReturnType<typeof setup>,
	readerId: string
): { html: string; text: string } {
	const row = setupResult.store.deliveries.find(
		(delivery) => delivery.subscriberId === readerId
	);
	const message = setupResult.provider.delivered.get(row?.id ?? "");
	if (!message) {
		throw new Error("no email for the reader");
	}
	return { html: message.html, text: message.text };
}

/** The urls the tracked links of an email lead to, through the stored links. */
function trackedUrls(
	html: string,
	links: readonly { url: string }[]
): string[] {
	const urls: string[] = [];
	for (const [, token] of html.matchAll(LINK_TOKEN_RE)) {
		const click = verifyNewsletterToken(KEYS, token, "click", new Date());
		const index = click.ok ? click.claims.linkIndex : null;
		if (index !== null) {
			const url = links[index]?.url;
			if (url) {
				urls.push(url);
			}
		}
	}
	return urls;
}

describe("runIssueSend with picks", () => {
	it("gives a reader with topics the block and a reader without the issue as it is", async () => {
		const run = setup();
		const { deps, issue, picks, store } = run;
		const fan = store.addReader({ userId: "u1" });
		const plain = store.addReader({ userId: "u2" });
		const guest = store.addReader({});
		picks.profiles.set("u1", profileOf({ topics: ["developer-tools"] }));
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 3, failed: 0, dropped: 0 });
		const withPicks = emailOf(run, fan.id);
		expect(withPicks.html).toContain(BLOCK_TITLE);
		expect(withPicks.text).toContain(TEXT_TITLE);
		expect(withPicks.text).toContain("Matches developer tools");
		for (const reader of [plain, guest]) {
			const general = emailOf(run, reader.id);
			expect(general.html).not.toContain(BLOCK_TITLE);
			expect(general.text).not.toContain(TEXT_TITLE);
		}
	});

	it("tracks every link of a reader's block, the topics link included", async () => {
		const run = setup();
		const { deps, issue, picks, store } = run;
		const fan = store.addReader({ userId: "u1" });
		picks.profiles.set("u1", profileOf({ topics: ["developer-tools"] }));
		await runIssueSend(issue.id, deps);
		const { html } = emailOf(run, fan.id);
		const stored = store.issue(issue.id).links;
		const urls = trackedUrls(html, stored);
		expect(urls).toContain(topicsPageUrl(SETTINGS.siteUrl));
		expect(urls).toContain("https://app.updatenight.com/tools/inkline");
		// Every address the email shows outside the token links is a system
		// page (pixel, unsubscribe, settings), never a pick or the topics page.
		expect(html).not.toContain(`href="${topicsPageUrl(SETTINGS.siteUrl)}"`);
		expect(stored.map((link) => link.url).slice(0, 2)).toEqual([
			"https://app.updatenight.com/tools/inkline",
			"https://news.example.com/story",
		]);
	});

	it("sends a reader whose profile cannot be read the general issue and goes on", async () => {
		const run = setup();
		const { deps, issue, logs, picks, store } = run;
		const broken = store.addReader({ userId: "bad" });
		const fan = store.addReader({ userId: "u1" });
		picks.broken.add("bad");
		picks.profiles.set("u1", profileOf({ topics: ["llms"] }));
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 2, failed: 0, dropped: 0 });
		expect(store.issue(issue.id).status).toBe("sent");
		expect(emailOf(run, broken.id).html).not.toContain(BLOCK_TITLE);
		expect(emailOf(run, fan.id).html).toContain(BLOCK_TITLE);
		const line = logs.find((entry) => entry.includes("picks of one reader"));
		expect(line).toContain("profile read failed");
		expect(logs.join("\n")).not.toContain("@");
	});

	it("keeps the daily for paid readers and picks only from the daily's content", async () => {
		const run = setup("daily");
		const { deps, issue, picks, store } = run;
		const paid = store.addReader({ userId: "p1", daily: true, weekly: false });
		store.addReader({ userId: "f1", daily: true, weekly: false });
		store.plans.set("p1", { tier: "pro", status: "active" });
		picks.profiles.set("p1", profileOf({ topics: ["llms"] }));
		picks.profiles.set("f1", profileOf({ topics: ["llms"] }));
		const result = await runIssueSend(issue.id, deps);
		expect(result.sent).toBe(1);
		expect(store.deliveries.map((row) => row.subscriberId)).toEqual([paid.id]);
		// The free reader's profile was never read: they get no daily at all.
		expect(picks.profileReads).not.toContain("f1");
		const { text } = emailOf(run, paid.id);
		expect(text).toContain(TEXT_TITLE);
		expect(text).toContain("Matches LLMs and models");
	});
});
