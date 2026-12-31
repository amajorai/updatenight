import { describe, expect, it } from "bun:test";
import {
	POST_ID,
	SITE,
	type SocialLinksSetup,
	saveBluesky,
	saveMastodon,
	socialLinksSetup,
} from "../../../test-fixtures/social-links-setup.ts";
import { queueCrossPosts } from "./queue.ts";
import {
	CHECK_WAIT_MS,
	LEASE_MS,
	RETRY_WAITS_MS,
	runCrossPosts,
	UNKNOWN_REASON,
	WAITING_REASON,
} from "./worker.ts";

const noKick = () => undefined;
const POST_PATHS = { bluesky: "createRecord", mastodon: "/api/v1/statuses" };

async function queued(
	platform: "bluesky" | "mastodon"
): Promise<SocialLinksSetup> {
	const setup = socialLinksSetup();
	const account =
		platform === "bluesky"
			? await saveBluesky(setup)
			: await saveMastodon(setup);
	await queueCrossPosts("ada", POST_ID, [account.id], setup.deps, noKick);
	return setup;
}

const job = async (setup: SocialLinksSetup) => {
	const [first] = await setup.memory.store.listJobs("ada", 1);
	if (!first) {
		throw new Error("no job");
	}
	return first;
};

/** A server that stopped in the middle, before or after the post request. */
async function crash(setup: SocialLinksSetup, posting: boolean) {
	const { store } = setup.memory;
	const now = setup.deps.now();
	const taken = await store.claimJob(
		"dead",
		now,
		new Date(now.getTime() + LEASE_MS)
	);
	if (posting) {
		expect(await store.startPosting(taken?.id ?? "", "dead")).toBe(true);
	}
	setup.later(LEASE_MS + 1);
}

describe("sending copies", () => {
	it("posts to Bluesky with a link back and its facet", async () => {
		const setup = await queued("bluesky");
		expect(await runCrossPosts(setup.deps)).toBe(1);
		const [record] = [...setup.networks.records.values()];
		expect(record?.text).toBe(
			`Hello from the test\n\n${SITE}/posts/${POST_ID}`
		);
		expect(record?.facets).toHaveLength(1);
		const done = await job(setup);
		expect(done.status).toBe("sent");
		expect(done.externalUrl).toStartWith("https://bsky.app/profile/");
	});

	it("posts to Mastodon with the server's own limit", async () => {
		const setup = await queued("mastodon");
		setup.networks.limits.max = 60;
		setup.state.posts.set(POST_ID, "word ".repeat(50));
		await runCrossPosts(setup.deps);
		const [text] = [...setup.networks.statuses.values()];
		expect(text).toEndWith(`…\n\n${SITE}/posts/${POST_ID}`);
		expect((await job(setup)).status).toBe("sent");
	});

	it("does nothing while linked accounts are off", async () => {
		const setup = await queued("bluesky");
		setup.state.config = null;
		expect(await runCrossPosts(setup.deps)).toBe(0);
		expect(setup.networks.calls).toHaveLength(0);
	});

	it("sends once with several servers at the same time", async () => {
		const setup = await queued("mastodon");
		const counts = await Promise.all(
			Array.from({ length: 5 }, () => runCrossPosts(setup.deps))
		);
		expect(counts.reduce((sum, count) => sum + count, 0)).toBe(1);
		expect(setup.networks.callsTo(POST_PATHS.mastodon)).toHaveLength(1);
		await runCrossPosts(setup.deps);
		expect(setup.networks.callsTo(POST_PATHS.mastodon)).toHaveLength(1);
	});
});

describe("a server that stops", () => {
	it("leaves what is due to the next server", async () => {
		const setup = await queued("mastodon");
		expect(await runCrossPosts(setup.deps, () => true)).toBe(0);
		expect(setup.networks.callsTo(POST_PATHS.mastodon)).toHaveLength(0);
		expect(await runCrossPosts(setup.deps, () => false)).toBe(1);
		expect(setup.networks.callsTo(POST_PATHS.mastodon)).toHaveLength(1);
	});

	it("still writes down the copy it is sending", async () => {
		const setup = await queued("mastodon");
		// The stop comes once the copy is taken: its lanes find nothing new.
		const { store } = setup.memory;
		const claimJob = store.claimJob.bind(store);
		let stopping = false;
		store.claimJob = async (...input) => {
			const taken = await claimJob(...input);
			stopping = true;
			return taken;
		};
		expect(await runCrossPosts(setup.deps, () => stopping)).toBe(1);
		expect((await job(setup)).status).toBe("sent");
	});
});

describe("a crash in the middle", () => {
	it("sends again when the post request had not started", async () => {
		const setup = await queued("mastodon");
		await crash(setup, false);
		await runCrossPosts(setup.deps);
		expect(setup.networks.callsTo(POST_PATHS.mastodon)).toHaveLength(1);
		expect((await job(setup)).status).toBe("sent");
	});

	it("does not send again when it had started", async () => {
		const setup = await queued("mastodon");
		await crash(setup, true);
		await runCrossPosts(setup.deps);
		await runCrossPosts(setup.deps);
		expect(setup.networks.calls).toHaveLength(0);
		const left = await job(setup);
		expect(left.status).toBe("unknown");
		expect(left.reason).toBe(UNKNOWN_REASON);
	});

	it("stops an attempt whose job another server took over", async () => {
		const setup = await queued("mastodon");
		const { store } = setup.memory;
		await crash(setup, false);
		await store.releaseExpired(setup.deps.now(), UNKNOWN_REASON);
		expect(await store.startPosting((await job(setup)).id, "dead")).toBe(false);
	});

	it("takes the late answer of an attempt that was given up", async () => {
		const setup = await queued("mastodon");
		const { store } = setup.memory;
		await crash(setup, true);
		await store.releaseExpired(setup.deps.now(), UNKNOWN_REASON);
		const { id } = await job(setup);
		await store.finishJob(id, "dead", { status: "sent", url: null });
		expect((await job(setup)).status).toBe("sent");
	});
});

describe("an unknown outcome", () => {
	for (const platform of ["bluesky", "mastodon"] as const) {
		for (const failure of ["lost", 503] as const) {
			it(`is not sent again by itself (${platform}, ${failure})`, async () => {
				const setup = await queued(platform);
				setup.networks.fail(POST_PATHS[platform], failure);
				await runCrossPosts(setup.deps);
				expect((await job(setup)).status).toBe("unknown");
				setup.later(24 * 60 * 60 * 1000);
				await runCrossPosts(setup.deps);
				expect(setup.networks.callsTo(POST_PATHS[platform])).toHaveLength(1);
			});
		}
	}

	it("finds the Bluesky post of the first try on Send again", async () => {
		const setup = await queued("bluesky");
		setup.networks.fail("createRecord", "lost");
		await runCrossPosts(setup.deps);
		const { id } = await job(setup);
		expect(await setup.memory.store.retryJob("ada", id, setup.deps.now())).toBe(
			true
		);
		await runCrossPosts(setup.deps);
		expect(setup.networks.callsTo("createRecord")).toHaveLength(1);
		expect(setup.networks.records.size).toBe(1);
		expect((await job(setup)).status).toBe("sent");
	});

	it("sends the same key to Mastodon on Send again", async () => {
		const setup = await queued("mastodon");
		setup.networks.fail(POST_PATHS.mastodon, "lost");
		await runCrossPosts(setup.deps);
		const { id } = await job(setup);
		await setup.memory.store.retryJob("ada", id, setup.deps.now());
		await runCrossPosts(setup.deps);
		expect(setup.networks.statuses.size).toBe(1);
	});
});

describe("a clear failure", () => {
	it("waits longer each time and then fails", async () => {
		const setup = await queued("bluesky");
		setup.networks.fail(
			"createSession",
			...RETRY_WAITS_MS.map(() => 503),
			"unreached"
		);
		for (const wait of RETRY_WAITS_MS) {
			expect(await runCrossPosts(setup.deps)).toBe(1);
			expect((await job(setup)).status).toBe("queued");
			setup.later(wait - 1);
			expect(await runCrossPosts(setup.deps)).toBe(0);
			setup.later(1);
		}
		await runCrossPosts(setup.deps);
		const done = await job(setup);
		expect(done.status).toBe("failed");
		expect(done.reason).toBe("Bluesky has a problem right now.");
		expect(setup.networks.records.size).toBe(0);
	});

	it("asks to link again when the sign-in is refused", async () => {
		const setup = await queued("mastodon");
		setup.networks.tokens.clear();
		await runCrossPosts(setup.deps);
		expect((await job(setup)).status).toBe("failed");
		const [account] = await setup.memory.store.listAccounts("ada");
		expect(account?.needsRelink).toBe(true);
	});

	it("retries a problem of ours before the post request", async () => {
		const setup = await queued("bluesky");
		const deps = {
			...setup.deps,
			isPro: () => Promise.reject(new Error("billing is away")),
		};
		await runCrossPosts(deps);
		expect((await job(setup)).status).toBe("queued");
		expect(setup.networks.calls).toHaveLength(0);
	});
});

describe("a post that the automatic check has not read", () => {
	const WAIT_MS = 5 * 60 * 1000;

	async function waiting() {
		const setup = await queued("mastodon");
		setup.state.waitsUntil = new Date(setup.deps.now().getTime() + WAIT_MS);
		await runCrossPosts(setup.deps);
		return setup;
	}

	it("is copied once the check has read it", async () => {
		const setup = await waiting();
		expect(setup.networks.calls).toHaveLength(0);
		expect(await job(setup)).toMatchObject({
			reason: WAITING_REASON,
			status: "queued",
		});
		setup.state.waitsUntil = null;
		setup.later(CHECK_WAIT_MS);
		await runCrossPosts(setup.deps);
		expect(await job(setup)).toMatchObject({ reason: null, status: "sent" });
		expect(setup.networks.callsTo(POST_PATHS.mastodon)).toHaveLength(1);
	});

	it("is never copied when the check holds it", async () => {
		const setup = await waiting();
		setup.state.posts.clear();
		setup.later(WAIT_MS);
		await runCrossPosts(setup.deps);
		expect(setup.networks.calls).toHaveLength(0);
		expect((await job(setup)).status).toBe("failed");
	});

	it("waits no longer than its limit, and uses up no try", async () => {
		const setup = await waiting();
		for (let ms = CHECK_WAIT_MS; ms < WAIT_MS; ms += CHECK_WAIT_MS) {
			setup.later(CHECK_WAIT_MS);
			expect(await runCrossPosts(setup.deps)).toBe(1);
		}
		expect(setup.networks.calls).toHaveLength(0);
		expect((await job(setup)).attempts).toBe(0);
		setup.later(CHECK_WAIT_MS);
		await runCrossPosts(setup.deps);
		expect(await job(setup)).toMatchObject({ attempts: 1, status: "sent" });
	});
});

describe("what may have changed since the post", () => {
	it("sends nothing without Pro", async () => {
		const setup = await queued("bluesky");
		setup.state.pro = false;
		await runCrossPosts(setup.deps);
		expect(setup.networks.calls).toHaveLength(0);
		expect((await job(setup)).reason).toBe("Linked accounts come with Pro.");
	});

	it("sends nothing when the post is gone", async () => {
		const setup = await queued("bluesky");
		setup.state.posts.clear();
		await runCrossPosts(setup.deps);
		expect(setup.networks.calls).toHaveLength(0);
		expect((await job(setup)).status).toBe("failed");
	});

	it("sends nothing when the account is unlinked", async () => {
		const setup = await queued("bluesky");
		setup.memory.accounts.length = 0;
		await runCrossPosts(setup.deps);
		expect(setup.networks.calls).toHaveLength(0);
		expect((await job(setup)).status).toBe("failed");
	});
});
