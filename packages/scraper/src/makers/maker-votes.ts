/**
 * Which publisher the tools of a maker already name. Most tools got their
 * publisher from the AI's answer when they were added; a tool of the same
 * GitHub owner or the same site that got none belongs to the same one.
 */
import type { Model } from "../bulk/deps.ts";
import { isAccountPublisher, type OutletRef } from "../outlets/outlet-key.ts";
import type { Publisher, PublisherIndex } from "../outlets/publisher-index.ts";
import { type MakerAddresses, makerKeysOf } from "./maker-key.ts";

/** A tool as a vote: its addresses and the publisher it names, if any. */
type VotingTool = MakerAddresses & { brandId?: unknown };

export class MakerVotes {
	private readonly byKey = new Map<string, Map<string, number>>();

	constructor(tools: readonly VotingTool[] = []) {
		for (const tool of tools) {
			if (tool.brandId) {
				for (const key of makerKeysOf(tool)) {
					this.add(key, String(tool.brandId));
				}
			}
		}
	}

	add(key: string, brandId: string): void {
		const votes = this.byKey.get(key) ?? new Map<string, number>();
		votes.set(brandId, (votes.get(brandId) ?? 0) + 1);
		this.byKey.set(key, votes);
	}

	/**
	 * The publisher more than half the tools of a maker name, or undefined:
	 * on a split there is no answer worth trusting.
	 */
	winner(key: string): string | undefined {
		const votes = this.byKey.get(key);
		if (!votes) {
			return;
		}
		const total = [...votes.values()].reduce((sum, count) => sum + count, 0);
		for (const [brandId, count] of votes) {
			if (count * 2 > total) {
				return brandId;
			}
		}
		return;
	}

	/**
	 * The publisher the tools of a maker name, when it is plainly that
	 * maker. For an account the winner must be the account itself (the same
	 * rule as a GitHub avatar, outlet-key.ts): two tools of liquidslr filed
	 * under "Pagefy", one product of that account, do not make Pagefy the
	 * maker of the third.
	 */
	publisherOf(ref: OutletRef, publishers: PublisherIndex): Publisher | null {
		const voted = this.winner(ref.key);
		const publisher = voted ? publishers.get(voted) : null;
		if (!publisher || (ref.account && !isAccountPublisher(publisher, ref))) {
			return null;
		}
		return publisher;
	}
}

/** The votes of every tool that has a publisher. */
export async function loadMakerVotes(Entry: Model): Promise<MakerVotes> {
	const tools: VotingTool[] = await Entry.find({
		kind: { $ne: "component" },
		brandId: { $exists: true },
	})
		.select({ brandId: 1, homepageUrl: 1, repoUrl: 1 })
		.lean();
	return new MakerVotes(tools);
}
