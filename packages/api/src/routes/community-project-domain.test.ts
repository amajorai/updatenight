import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";

let found = true;
const checked: Record<string, unknown>[] = [];
mock.module("../lib/domain-verify-store.ts", () => ({
	liveDomainReaders: () => ({}),
	runStoredCheck: (row: Record<string, unknown>) => {
		checked.push(row);
		return Promise.resolve({
			ok: found,
			method: found ? "dns" : null,
			status: found ? "verified" : "pending",
		});
	},
}));

// "calls" and "results" are new objects after each reset, so read them from
// the module and never copy them.
const fixtures = await import("./community-public.fixtures.ts");
const {
	NOW,
	PROJECT_ID,
	resetCommunityFixtures,
	send,
	sequence,
	session,
	signedIn,
	storedProject,
} = fixtures;
const { MAX_DOMAINS_PER_PERSON } = await import(
	"./community-project-domain-routes.ts"
);

const TOKEN = "0123456789abcdef0123456789abcdef";
const PROVEN_AT = new Date("2026-05-01T00:00:00.000Z");
const SINCE = PROVEN_AT.toISOString();
const PATH = `/projects/${PROJECT_ID}/domain`;
const TEAM = "66db000000000000000000aa";

const proof = (over: Record<string, unknown> = {}) => ({
	_id: "proof-1",
	createdBy: "user-1",
	domain: "demo.example",
	failCount: 0,
	orgId: "user:user-1",
	status: "verified",
	token: TOKEN,
	verifiedAt: PROVEN_AT,
	...over,
});

type Body = Record<string, unknown>;
const read = async (response: Response) => (await response.json()) as Body;

beforeAll(() => {
	setSystemTime(NOW);
});
afterAll(() => {
	setSystemTime();
});
beforeEach(() => {
	resetCommunityFixtures();
	found = true;
	checked.length = 0;
});
afterEach(() => {
	Reflect.deleteProperty(process.env, "PROJECT_DOMAINS_ENABLED");
});

async function shownBadge(): Promise<unknown> {
	return (await read(await send("GET", `/projects/${PROJECT_ID}`))).verified;
}

describe("the badge of a project", () => {
	beforeEach(() => {
		fixtures.results["ShowcaseProject.findOne"] = storedProject;
	});

	it("shows with the domain and since when, on the page and in lists", async () => {
		fixtures.results["DomainVerification.find"] = [proof()];
		fixtures.results["ShowcaseProject.find"] = [storedProject];
		fixtures.results["ShowcaseProject.countDocuments"] = 1;
		const badge = { domain: "demo.example", since: SINCE };
		expect(await shownBadge()).toEqual(badge);
		const list = await send("GET", "/projects");
		const text = await list.text();
		expect(JSON.parse(text).items[0].verified).toEqual(badge);
		expect(text).not.toContain("user-1");
		expect(text).not.toContain(TOKEN);
		expect(fixtures.calls["DomainVerification.find"]?.[0]?.[0]).toEqual({
			domain: { $in: ["demo.example"] },
			status: "verified",
		});
	});

	it("is left out without a proof of the owner's own", async () => {
		expect(await shownBadge()).toBeUndefined();
		fixtures.results["DomainVerification.find"] = [
			proof({ orgId: "user:user-2" }),
		];
		expect(await shownBadge()).toBeUndefined();
	});

	it("comes from a team only while the owner is a member", async () => {
		fixtures.results["DomainVerification.find"] = [proof({ orgId: TEAM })];
		expect(await shownBadge()).toBeUndefined();
		fixtures.results["member.find"] = [
			{ organizationId: TEAM, userId: "user-1" },
		];
		expect(await shownBadge()).toEqual({
			domain: "demo.example",
			since: SINCE,
		});
	});

	it("goes when the website is on another domain", async () => {
		fixtures.results["DomainVerification.find"] = [proof()];
		fixtures.results["ShowcaseProject.findOne"] = {
			...storedProject,
			demoUrl: "https://other.example",
		};
		expect(await shownBadge()).toBeUndefined();
	});

	it("never covers everybody on a shared host", async () => {
		fixtures.results["ShowcaseProject.findOne"] = {
			...storedProject,
			demoUrl: "https://ada.vercel.app",
		};
		fixtures.results["DomainVerification.find"] = [
			proof({ domain: "vercel.app" }),
		];
		expect(await shownBadge()).toBeUndefined();
		fixtures.results["DomainVerification.find"] = [
			proof({ domain: "ada.vercel.app" }),
		];
		expect(await shownBadge()).toEqual({
			domain: "ada.vercel.app",
			since: SINCE,
		});
	});

	it("is missing, and the project still shows, when the read fails", async () => {
		fixtures.results["DomainVerification.find"] = new Error("away");
		const response = await send("GET", `/projects/${PROJECT_ID}`);
		expect(response.status).toBe(200);
		expect((await read(response)).verified).toBeUndefined();
	});

	it("lets only the owner see that the domain can be proven", async () => {
		const visitor = await send("GET", `/projects/${PROJECT_ID}`);
		expect((await read(visitor)).canVerify).toBeUndefined();
		session.viewer = signedIn;
		const own = await send("GET", `/projects/${PROJECT_ID}`);
		expect(own.headers.get("cache-control")).toBe("private, no-store");
		expect((await read(own)).canVerify).toBe(true);
	});

	it("is off with its switch, together with the button and the routes", async () => {
		process.env.PROJECT_DOMAINS_ENABLED = "false";
		session.viewer = signedIn;
		fixtures.results["DomainVerification.find"] = [proof()];
		const body = await read(await send("GET", `/projects/${PROJECT_ID}`));
		expect(body.verified).toBeUndefined();
		expect(body.canVerify).toBeUndefined();
		expect((await send("GET", PATH)).status).toBe(404);
		expect((await send("POST", PATH)).status).toBe(404);
	});
});

describe("the proof of a project's domain", () => {
	beforeEach(() => {
		session.viewer = signedIn;
		fixtures.results["ShowcaseProject.findOne"] = storedProject;
		fixtures.results["DomainVerification.countDocuments"] = 0;
	});

	it("needs the signed-in owner on every route", async () => {
		session.viewer = null;
		const routes = [
			["GET", PATH],
			["POST", PATH],
			["POST", `${PATH}/check`],
			["DELETE", PATH],
		] as const;
		for (const [method, path] of routes) {
			expect((await send(method, path)).status).toBe(401);
		}
		session.viewer = signedIn;
		fixtures.results["ShowcaseProject.findOne"] = null;
		for (const [method, path] of routes) {
			expect((await send(method, path)).status).toBe(404);
		}
		expect(fixtures.calls["ShowcaseProject.findOne"]?.[0]?.[0]).toEqual({
			_id: PROJECT_ID,
			ownerId: "user-1",
			status: "published",
		});
		expect(
			fixtures.calls["DomainVerification.findOneAndUpdate"]
		).toBeUndefined();
		expect(fixtures.calls["DomainVerification.deleteOne"]).toBeUndefined();
	});

	it("starts one for the website's own domain, and hands back what to publish", async () => {
		fixtures.results["DomainVerification.findOneAndUpdate"] = proof({
			status: "pending",
			verifiedAt: null,
		});
		const response = await send("POST", PATH, { domain: "victim.example" });
		expect(response.status).toBe(201);
		const body = await read(response);
		expect(body).toMatchObject({
			domain: "demo.example",
			provable: true,
			record: {
				status: "pending",
				proof: { value: `updatenight-verification=${TOKEN}` },
			},
			sharedHost: false,
			verified: null,
		});
		expect(
			fixtures.calls["DomainVerification.findOneAndUpdate"]?.[0]?.[0]
		).toEqual({
			orgId: "user:user-1",
			domain: "demo.example",
		});
	});

	it("answers the same proof when asked again", async () => {
		fixtures.results["DomainVerification.findOne"] = proof();
		const response = await send("POST", PATH);
		expect(response.status).toBe(200);
		expect(
			fixtures.calls["DomainVerification.findOneAndUpdate"]
		).toBeUndefined();
	});

	it("refuses shared sites, a missing website and too many domains", async () => {
		fixtures.results["ShowcaseProject.findOne"] = {
			...storedProject,
			demoUrl: "https://github.com/ada/tool",
		};
		expect((await send("POST", PATH)).status).toBe(409);
		fixtures.results["ShowcaseProject.findOne"] = {
			...storedProject,
			demoUrl: undefined,
		};
		expect((await send("POST", PATH)).status).toBe(409);
		fixtures.results["ShowcaseProject.findOne"] = storedProject;
		fixtures.results["DomainVerification.countDocuments"] =
			MAX_DOMAINS_PER_PERSON;
		expect((await send("POST", PATH)).status).toBe(409);
		expect(
			fixtures.calls["DomainVerification.findOneAndUpdate"]
		).toBeUndefined();
	});

	it("limits how many proofs a person starts in a row", async () => {
		fixtures.results["DomainVerification.findOneAndUpdate"] = proof({
			status: "pending",
		});
		const statuses: number[] = [];
		while (statuses.length < 50 && statuses.at(-1) !== 429) {
			statuses.push((await send("POST", PATH)).status);
		}
		expect(statuses[0]).toBe(201);
		expect(statuses.at(-1)).toBe(429);
	});

	it("checks the proof and answers the new state", async () => {
		fixtures.results["DomainVerification.findOne"] = sequence(
			proof({ status: "pending" }),
			proof()
		);
		fixtures.results["DomainVerification.findOneAndUpdate"] = proof({
			status: "pending",
		});
		fixtures.results["DomainVerification.find"] = [proof()];
		const response = await send("POST", `${PATH}/check`);
		expect(response.status).toBe(200);
		expect(await read(response)).toMatchObject({
			found: true,
			record: { status: "verified" },
			verified: { domain: "demo.example", since: SINCE },
		});
		expect(checked).toHaveLength(1);
	});

	it("checks at most once every ten seconds, and not without a proof", async () => {
		expect((await send("POST", `${PATH}/check`)).status).toBe(404);
		fixtures.results["DomainVerification.findOne"] = proof();
		// No row left to take: another check took the turn.
		fixtures.results["DomainVerification.findOneAndUpdate"] = null;
		expect((await send("POST", `${PATH}/check`)).status).toBe(429);
		expect(checked).toHaveLength(0);
	});

	it("removes only the person's own proof", async () => {
		const response = await send("DELETE", PATH);
		expect(response.status).toBe(200);
		expect((await read(response)).record).toBeNull();
		expect(fixtures.calls["DomainVerification.deleteOne"]?.[0]?.[0]).toEqual({
			orgId: "user:user-1",
			domain: "demo.example",
		});
	});
});
