import { LISTED } from "../routes/community-visibility.ts";
import { KNOWN_STACKS } from "./known-stacks-data.ts";

export interface CommunityCounts {
	events: number;
	projects: number;
	stacks: number;
	talent: number;
}

/**
 * How many real entries each community section has: public, listed records
 * of real people. Accounts on the reserved test and example domains are not
 * counted, so test and demo records never open a section to search.
 *
 * The web asks on every page (the nav hides sections without enough
 * entries), so the answer is kept for a few minutes in this process.
 */

const KEEP_MS = 5 * 60_000;

// RFC 2606 and RFC 6761 names that never belong to a real person.
const TEST_TLDS = [".test", ".example", ".invalid", ".localhost"];
const TEST_DOMAINS = ["example.com", "example.net", "example.org"];

export function isTestEmail(email: string): boolean {
	const at = email.lastIndexOf("@");
	const domain =
		at < 0
			? ""
			: email
					.slice(at + 1)
					.trim()
					.toLowerCase();
	if (!domain) {
		return true;
	}
	return (
		TEST_TLDS.some((tld) => domain.endsWith(tld)) ||
		TEST_DOMAINS.some((name) => domain === name || domain.endsWith(`.${name}`))
	);
}

// Matches the e-mail addresses isTestEmail rejects, for a database query.
export const TEST_EMAIL_PATTERN =
	/@(?:[^@]+\.)?(?:[^@.]+\.(?:test|example|invalid|localhost)|example\.(?:com|net|org))$/i;

const HAS_TEXT = { $regex: /\S/ };

/** The query each section counts with, minus the given test accounts. */
export function communityCountFilters(testIds: string[], now: Date) {
	const notTest = { $nin: testIds };
	return {
		events: { ...LISTED, endsAt: { $gte: now }, organizerId: notTest },
		projects: { ...LISTED, ownerId: notTest },
		stacks: { listed: true, "items.0": { $exists: true }, ownerId: notTest },
		talent: {
			$or: [{ headline: HAS_TEXT }, { bio: HAS_TEXT }],
			accountType: "builder",
			isPublic: true,
			userId: notTest,
		},
	};
}

async function countNow(): Promise<CommunityCounts> {
	const { BuildEvent, BuilderProfile, SharedStack, ShowcaseProject, User } =
		await import("@updatenight/db");
	const testUsers = await User.find(
		{ email: { $regex: TEST_EMAIL_PATTERN } },
		{ _id: 1 }
	).lean<{ _id: unknown }[]>();
	const filters = communityCountFilters(
		testUsers.map((user) => String(user._id)),
		new Date()
	);
	const [events, projects, sharedStacks, talent] = await Promise.all([
		BuildEvent.countDocuments(filters.events),
		ShowcaseProject.countDocuments(filters.projects),
		SharedStack.countDocuments(filters.stacks),
		BuilderProfile.countDocuments(filters.talent),
	]);
	return {
		events,
		projects,
		stacks: KNOWN_STACKS.length + sharedStacks,
		talent,
	};
}

let known: { at: number; counts: CommunityCounts } | null = null;
let pending: Promise<CommunityCounts> | null = null;

export async function communityCounts(): Promise<CommunityCounts> {
	if (known && Date.now() - known.at < KEEP_MS) {
		return known.counts;
	}
	pending ??= countNow()
		.then((counts) => {
			known = { at: Date.now(), counts };
			return counts;
		})
		.finally(() => {
			pending = null;
		});
	return await pending;
}

/** Forgets the kept counts. For tests. */
export function resetCommunityCounts(): void {
	known = null;
	pending = null;
}
