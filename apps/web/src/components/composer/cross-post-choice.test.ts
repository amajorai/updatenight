import { afterEach, describe, expect, it } from "bun:test";
import type {
	LinkedSocialAccount,
	MySocialLinks,
} from "@updatenight/types/social-links";
import { forgetLiveState, mySocialLinks } from "@/src/lib/live-state";
import {
	closedAccounts,
	crossPostTo,
	isPicked,
	openAccounts,
	pickAccount,
} from "./cross-post-choice";

const account = (
	id: string,
	change: Partial<LinkedSocialAccount> = {}
): LinkedSocialAccount => ({
	handle: `${id}.test`,
	id,
	needsRelink: false,
	platform: "bluesky",
	profileUrl: `https://bsky.app/profile/${id}`,
	selected: true,
	...change,
});

const links = (
	accounts: LinkedSocialAccount[],
	allowed = true
): MySocialLinks => ({ accounts, allowed, recent: [] });

afterEach(forgetLiveState);

describe("the accounts a post can go to", () => {
	it("keeps an account that must be linked again apart", () => {
		const good = account("ada");
		const closed = account("old", { needsRelink: true });
		expect(openAccounts(links([good, closed]))).toEqual([good]);
		expect(closedAccounts(links([good, closed]))).toEqual([closed]);
	});

	it("has none without the plan or before the answer is there", () => {
		const mine = [account("ada"), account("old", { needsRelink: true })];
		for (const state of [links(mine, false), undefined]) {
			expect(openAccounts(state)).toEqual([]);
			expect(closedAccounts(state)).toEqual([]);
		}
	});
});

describe("the choice", () => {
	it("is the last one until the member changes it", () => {
		expect(isPicked(account("ada"), undefined)).toBe(true);
		expect(isPicked(account("ada", { selected: false }), {})).toBe(false);
		expect(isPicked(account("ada"), { ada: false })).toBe(false);
	});

	it("goes with the post, none picked included", () => {
		mySocialLinks.sync(
			"me",
			links([
				account("ada"),
				account("work", { selected: false }),
				account("old", { needsRelink: true }),
			])
		);
		expect(crossPostTo()).toEqual(["ada"]);
		pickAccount("work", true);
		expect(crossPostTo()).toEqual(["ada", "work"]);
		pickAccount("ada", false);
		pickAccount("work", false);
		expect(crossPostTo()).toEqual([]);
	});

	it("is left out when there is nothing to pick from", () => {
		expect(crossPostTo()).toBeUndefined();
		mySocialLinks.sync("me", links([account("ada")], false));
		expect(crossPostTo()).toBeUndefined();
	});
});
