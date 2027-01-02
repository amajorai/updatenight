import { beforeEach, describe, expect, mock, test } from "bun:test";

let accounts: Record<string, unknown>[] = [];
let matches: unknown[] = [];
const people: Record<string, unknown[]> = {};
const asked: Record<string, unknown> = {};

const records = (name: string) => ({
	distinct: (field: string, filter: unknown) => {
		asked[`${name}.${field}`] = filter;
		return Promise.resolve(people[`${name}.${field}`] ?? []);
	},
});

mock.module("@updatenight/db", () => ({
	BuildEvent: records("BuildEvent"),
	CommunityPost: records("CommunityPost"),
	Follow: records("Follow"),
	Launch: records("Launch"),
	Save: records("Save"),
	SavedItem: records("SavedItem"),
	SharedStack: records("SharedStack"),
	ShowcaseProject: records("ShowcaseProject"),
	ToolRequest: records("ToolRequest"),
	User: {
		aggregate: (stages: Record<string, unknown>[]) => {
			matches.push(stages[0]?.$match);
			return Promise.resolve(
				stages.some((stage) => "$count" in stage) ? [{ count: 42 }] : accounts
			);
		},
	},
}));

const { countAccounts, realAccounts, SIGN_UP_WEEKS, signUpStats, weekDays } =
	await import("./signup-stats.ts");

// Saturday 2 January 2027, noon in Singapore.
const NOW = Date.UTC(2027, 0, 2, 4);
const at = (iso: string) => new Date(iso);
const account = (id: string, createdAt: string, emailVerified = true) => ({
	_id: id,
	createdAt: at(createdAt),
	emailVerified,
});

beforeEach(() => {
	accounts = [];
	matches = [];
	for (const key of [...Object.keys(people), ...Object.keys(asked)]) {
		delete people[key];
		delete asked[key];
	}
});

describe("the weeks of the sign-ups", () => {
	test("run from Monday to Sunday and end with this one", () => {
		const weeks = weekDays(NOW);
		expect(weeks).toHaveLength(SIGN_UP_WEEKS);
		expect(weeks.at(-1)).toEqual({ from: "2026-12-28", to: "2027-01-03" });
		expect(weeks.at(-2)).toEqual({ from: "2026-12-21", to: "2026-12-27" });
		expect(weeks[0]).toEqual({ from: "2026-11-09", to: "2026-11-15" });
	});

	test("start anew on Monday at midnight in Singapore", () => {
		const midnight = Date.UTC(2027, 0, 3, 16);
		expect(weekDays(midnight - 1).at(-1)?.from).toBe("2026-12-28");
		expect(weekDays(midnight).at(-1)?.from).toBe("2027-01-04");
	});

	test("count each account in its own week, by the day in Singapore", () => {
		const { confirmed, ids, weeks } = countAccounts(
			[
				// Sunday 23:59 and Monday 00:00 in Singapore.
				account("a", "2026-12-27T15:59:00Z"),
				account("b", "2026-12-27T16:00:00Z"),
				account("c", "2027-01-01T02:00:00Z", false),
				account("old", "2026-10-01T00:00:00Z"),
			],
			at("2026-12-27T16:00:00Z"),
			NOW
		);
		expect(weeks.map((week) => week.signUps)).toEqual([0, 0, 0, 0, 0, 0, 1, 2]);
		expect(ids).toEqual(["b", "c"]);
		expect(confirmed).toBe(1);
	});
});

describe("which accounts are real", () => {
	const env = {
		SITE_URL: "https://app.site.example",
		TEAM_ACCOUNT_IDS: " team-1, ,team-2",
	};
	const [testMail, ownMail, staff, team] = realAccounts(env).$nor as [
		{ email: { $regex: RegExp } },
		{ email: { $regex: RegExp } },
		{ role: { $regex: RegExp } },
		{ $expr: { $in: unknown[] } },
	];

	test("none at a test address or at the site's own", () => {
		expect(testMail.email.$regex.test("ada@example.com")).toBe(true);
		for (const [email, ours] of [
			["ada@site.example", true],
			["ada@Team.Site.example", true],
			["delivered@resend.dev", true],
			["success+1@simulator.amazonses.com", true],
			["ada@amazonses.com", false],
			["ada@mysite.example", false],
			["ada@site.example.org", false],
			["ada@siteXexample", false],
			["site.example@mail.org", false],
		] as const) {
			expect(ownMail.email.$regex.test(email)).toBe(ours);
		}
	});

	test("none of the staff", () => {
		for (const [role, isStaff] of [
			["admin", true],
			["user,editor", true],
			["user", false],
			["administrator", false],
		] as const) {
			expect(staff.role.$regex.test(role)).toBe(isStaff);
		}
	});

	test("none that the setting names", () => {
		expect(team.$expr.$in).toEqual([
			{ $toString: "$_id" },
			["team-1", "team-2"],
		]);
		expect(realAccounts({}).$nor.at(-1)).toEqual({
			$expr: { $in: [{ $toString: "$_id" }, []] },
		});
	});
});

describe("the steps of the new accounts", () => {
	test("count who confirmed the address and who did something", async () => {
		accounts = [
			account("a", "2027-01-01T02:00:00Z"),
			account("b", "2027-01-01T03:00:00Z"),
			account("c", "2027-01-01T04:00:00Z", false),
			account("before", "2026-12-20T04:00:00Z"),
		];
		people["Follow.followerId"] = ["a"];
		people["ToolRequest.userId"] = ["a"];
		// Someone else liked the same post.
		people["CommunityPost.likedBy"] = ["b", "someone"];

		const stats = await signUpStats(7, NOW);

		expect(stats.steps).toEqual({ acted: 2, confirmed: 2, signedUp: 3 });
		expect(stats.total).toBe(42);
		expect(stats.weeks.map((week) => week.signUps)).toEqual([
			0, 0, 0, 0, 0, 1, 0, 3,
		]);
		expect(Object.keys(asked)).toHaveLength(10);
		expect(asked["Save.userId"]).toEqual({ userId: { $in: ["a", "b", "c"] } });
	});

	test("read the accounts of every week shown, or of a longer range", async () => {
		await signUpStats(7, NOW);
		await signUpStats(90, NOW);
		const [week, , quarter] = matches as { createdAt: { $gte: Date } }[];
		expect(week?.createdAt.$gte).toEqual(at("2026-11-07T16:00:00Z"));
		expect(quarter?.createdAt.$gte).toEqual(at("2026-10-04T16:00:00Z"));
	});

	test("ask for no actions while nobody signed up", async () => {
		const stats = await signUpStats(7, NOW);
		expect(stats.steps).toEqual({ acted: 0, confirmed: 0, signedUp: 0 });
		expect(asked).toEqual({});
	});
});
