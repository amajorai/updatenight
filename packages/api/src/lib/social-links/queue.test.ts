import { describe, expect, it, mock } from "bun:test";
import {
	POST_ID,
	saveBluesky,
	saveMastodon,
	socialLinksSetup,
} from "../../../test-fixtures/social-links-setup.ts";
import { queueCrossPosts } from "./queue.ts";

const selected = async (setup: ReturnType<typeof socialLinksSetup>) =>
	(await setup.memory.store.listAccounts("ada")).map(
		(account) => account.selected
	);

describe("queueCrossPosts", () => {
	it("saves one job per picked account and starts sending", async () => {
		const setup = socialLinksSetup();
		const kick = mock(() => undefined);
		const ids = [(await saveBluesky(setup)).id, (await saveMastodon(setup)).id];
		expect(
			await queueCrossPosts("ada", POST_ID, ids, setup.deps, kick)
		).toEqual({ crossPosts: 2 });
		expect(kick).toHaveBeenCalledTimes(1);
		// The same post once more saves nothing new.
		await queueCrossPosts("ada", POST_ID, ids, setup.deps, kick);
		expect(setup.memory.jobs).toHaveLength(2);
	});

	it("saves one job when two requests come at once", async () => {
		const setup = socialLinksSetup();
		const { id } = await saveBluesky(setup);
		await Promise.all(
			[1, 2, 3].map(() =>
				queueCrossPosts("ada", POST_ID, [id], setup.deps, () => undefined)
			)
		);
		expect(setup.memory.jobs).toHaveLength(1);
	});

	it("remembers the choice, no account included", async () => {
		const setup = socialLinksSetup();
		await saveBluesky(setup);
		const mastodon = await saveMastodon(setup);
		const kick = () => undefined;
		await queueCrossPosts("ada", POST_ID, [mastodon.id], setup.deps, kick);
		expect(await selected(setup)).toEqual([false, true]);
		expect(await queueCrossPosts("ada", POST_ID, [], setup.deps, kick)).toEqual(
			{}
		);
		expect(await selected(setup)).toEqual([false, false]);
	});

	it("does not send to somebody else's account", async () => {
		const setup = socialLinksSetup();
		const other = await saveBluesky(setup, "grace");
		const kick = mock(() => undefined);
		expect(
			await queueCrossPosts("ada", POST_ID, [other.id], setup.deps, kick)
		).toEqual({ crossPostFailed: true });
		expect(setup.memory.jobs).toHaveLength(0);
		expect(kick).not.toHaveBeenCalled();
		const [account] = await setup.memory.store.listAccounts("grace");
		expect(account?.selected).toBe(true);
	});

	it("queues nothing without Pro, or while it is off", async () => {
		const setup = socialLinksSetup();
		const { id } = await saveBluesky(setup);
		setup.state.pro = false;
		expect(await queueCrossPosts("ada", POST_ID, [id], setup.deps)).toEqual({
			crossPostFailed: true,
		});
		setup.state.pro = true;
		setup.state.config = null;
		expect(await queueCrossPosts("ada", POST_ID, [id], setup.deps)).toEqual({});
		expect(setup.memory.jobs).toHaveLength(0);
	});

	it("never throws, because the post itself is up", async () => {
		const setup = socialLinksSetup();
		const deps = {
			...setup.deps,
			store: () => Promise.reject(new Error("database is away")),
		};
		expect(await queueCrossPosts("ada", POST_ID, ["x"], deps)).toEqual({
			crossPostFailed: true,
		});
	});
});
