import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";
import { memoryLaunches } from "@updatenight/db/testing/memory-launches";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import {
	addLaunchDays,
	FREE_LAUNCH_PLACES,
	LAUNCH_DAYS_AHEAD,
	LAUNCH_PAST_DAYS,
	launchDayOf,
	PAID_LAUNCH_PLACES,
} from "@updatenight/types/launches";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

const OWNER = "owner-1";
const OTHER = "other-1";
const NOW = new Date("2026-12-31T12:00:00.000Z");
const TODAY = launchDayOf(NOW);
const TOMORROW = addLaunchDays(TODAY, 1);
const LATER = addLaunchDays(TODAY, 2);

let viewerId: string | null = OWNER;
const viewer = () => (viewerId ? { id: viewerId } : null) as unknown as Viewer;

const launchRows: Doc[] = [];
const projectRows: Doc[] = [];
const profileRows: Doc[] = [];
let overBudget = false;
let forSale = true;

class CheckoutNotConfiguredError extends Error {}
const createCheckout = mock(async (_key: string, _successUrl: string) => ({
	url: "https://checkout.example.test/launch",
}));

mock.module("@updatenight/db", () => ({
	BuilderProfile: memoryModel(profileRows),
	Launch: memoryLaunches(launchRows),
	ShowcaseProject: memoryModel(projectRows),
}));
mock.module("@updatenight/payments/launch-dates", () => ({
	CheckoutNotConfiguredError,
	createLaunchDateCheckout: createCheckout,
	launchDatesForSale: () => forSale,
}));
mock.module("../middleware/guards.ts", () => signedInGuards(viewer));
class PublicWriteLimitError extends Error {}
mock.module("../lib/public-writes.ts", () => ({
	admitCommunityWrite: () =>
		overBudget
			? Promise.reject(new PublicWriteLimitError())
			: Promise.resolve(),
	admitLaunchCheckout: () =>
		overBudget
			? Promise.reject(new PublicWriteLimitError())
			: Promise.resolve(),
	PublicWriteLimitError,
}));

const { launches } = await import("./launches.ts");
const app = appWithViewer("/launches", launches, viewer);

let sequence = 0;
function project(ownerId = OWNER, overrides: Doc = {}): string {
	sequence += 1;
	const id = `a${sequence.toString(16).padStart(23, "0")}`;
	projectRows.push({
		_id: id,
		ownerId,
		ownerHandle: ownerId,
		ownerName: "Maker",
		ownerPublic: true,
		title: `Project ${sequence}`,
		tagline: "A small tool",
		description: "A small tool for notes",
		type: "tool",
		category: "Productivity",
		tags: [],
		coverStyle: "violet",
		status: "published",
		createdAt: NOW,
		...overrides,
	});
	return id;
}

/** A launch that is already stored, on place `place` of its day. */
function stored(overrides: Doc = {}): Doc {
	sequence += 1;
	const row: Doc = {
		_id: `b${sequence.toString(16).padStart(23, "0")}`,
		projectId: String(overrides.projectId ?? project()),
		ownerId: OWNER,
		day: TOMORROW,
		lane: "free",
		place: 1,
		status: "scheduled",
		likedBy: [],
		createdAt: new Date(NOW.getTime() + sequence),
		updatedAt: NOW,
		...overrides,
	};
	launchRows.push(row);
	return row;
}

// The list itself is /launches: with a slash at the end it is not a route.
const send = (method: string, path: string, body?: unknown) => {
	const rest = path === "/" || path.startsWith("/?") ? path.slice(1) : path;
	return app.request(`/launches${rest}`, jsonInit(method, body));
};

/** Fills a lane of a day with launches of other projects. */
function fill(day: string, lane: "free" | "paid", count: number): void {
	for (let place = 1; place <= count; place += 1) {
		stored({ day, lane, place, projectId: project(OTHER), ownerId: OTHER });
	}
}

beforeEach(() => {
	setSystemTime(NOW);
	launchRows.length = 0;
	projectRows.length = 0;
	profileRows.length = 0;
	profileRows.push(
		{ _id: "p1", userId: OWNER, isPublic: true },
		{ _id: "p2", userId: OTHER, isPublic: true }
	);
	viewerId = OWNER;
	overBudget = false;
	forSale = true;
	createCheckout.mockClear();
});
afterEach(() => {
	setSystemTime();
});

describe("scheduling a launch", () => {
	it("needs an account", async () => {
		viewerId = null;
		const body = { projectId: project(), day: TOMORROW };
		for (const [method, path] of [
			["POST", "/"],
			["POST", "/checkout"],
			["PATCH", "/a00000000000000000000001"],
			["DELETE", "/a00000000000000000000001"],
			["POST", "/a00000000000000000000001/like"],
			["GET", "/mine"],
		] as const) {
			const init = method === "GET" ? undefined : body;
			expect((await send(method, path, init)).status).toBe(401);
		}
		expect(launchRows).toHaveLength(0);
	});

	it("takes a free place, and answers the same request with the same launch", async () => {
		const body = { projectId: project(), day: TOMORROW };
		const first = await send("POST", "/", body);
		expect(first.status).toBe(201);
		const again = await send("POST", "/", body);
		expect(await again.json()).toEqual(await first.json());
		expect(launchRows).toHaveLength(1);
		expect(launchRows[0]).toMatchObject({
			day: TOMORROW,
			lane: "free",
			place: 1,
			status: "scheduled",
		});
	});

	it("refuses another person's, a hidden and an unknown project", async () => {
		for (const projectId of [
			project(OTHER),
			project(OWNER, { status: "hidden" }),
			"c00000000000000000000001",
		]) {
			const answer = await send("POST", "/", { projectId, day: TOMORROW });
			expect(answer.status).toBe(404);
		}
		expect(launchRows).toHaveLength(0);
	});

	it("needs a public profile", async () => {
		(profileRows[0] as Doc).isPublic = false;
		const answer = await send("POST", "/", {
			projectId: project(),
			day: TOMORROW,
		});
		expect(answer.status).toBe(409);
		expect((await answer.json()).reason).toBe("hidden_profile");
	});

	it("only takes a day from today up to the last open one", async () => {
		const projectId = project();
		for (const day of [
			addLaunchDays(TODAY, -1),
			addLaunchDays(TODAY, LAUNCH_DAYS_AHEAD + 1),
		]) {
			const answer = await send("POST", "/", { projectId, day });
			expect(answer.status).toBe(409);
			expect((await answer.json()).reason).toBe("bad_day");
		}
		for (const day of ["2027-02-30", "tomorrow"]) {
			expect((await send("POST", "/", { projectId, day })).status).toBe(400);
		}
		expect((await send("POST", "/", { projectId, day: TODAY })).status).toBe(
			201
		);
	});

	it("never overbooks a day when many ask at once", async () => {
		const asked = Array.from({ length: FREE_LAUNCH_PLACES * 3 }, () =>
			send("POST", "/", { projectId: project(), day: TOMORROW })
		);
		const statuses = (await Promise.all(asked)).map((answer) => answer.status);
		expect(statuses.filter((status) => status === 201)).toHaveLength(
			FREE_LAUNCH_PLACES
		);
		expect(statuses.filter((status) => status === 409)).toHaveLength(
			FREE_LAUNCH_PLACES * 2
		);
		expect(new Set(launchRows.map((row) => row.place)).size).toBe(
			FREE_LAUNCH_PLACES
		);
	});

	it("keeps one open launch per project, also for two requests at once", async () => {
		const projectId = project();
		const answers = await Promise.all([
			send("POST", "/", { projectId, day: TOMORROW }),
			send("POST", "/", { projectId, day: LATER }),
		]);
		expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
		expect(launchRows).toHaveLength(1);
	});

	it("lets a project launch again after its day", async () => {
		const projectId = project();
		stored({ projectId, day: addLaunchDays(TODAY, -1), openFor: projectId });
		const answer = await send("POST", "/", { projectId, day: TOMORROW });
		expect(answer.status).toBe(201);
	});

	it("stops at the hourly budget", async () => {
		overBudget = true;
		const body = { projectId: project(), day: TOMORROW };
		expect((await send("POST", "/", body)).status).toBe(429);
		expect((await send("POST", "/checkout", body)).status).toBe(429);
		expect(launchRows).toHaveLength(0);
	});
});

describe("a paid launch day", () => {
	it("is not served while nothing is for sale", async () => {
		forSale = false;
		const answer = await send("POST", "/checkout", {
			projectId: project(),
			day: TOMORROW,
		});
		expect(answer.status).toBe(404);
		expect((await (await send("GET", "/days")).json()).paid).toBe(false);
		expect(createCheckout).not.toHaveBeenCalled();
		expect(launchRows).toHaveLength(0);
	});

	it("holds a place and gives the same checkout when asked again", async () => {
		fill(TOMORROW, "free", FREE_LAUNCH_PLACES);
		const body = { projectId: project(), day: TOMORROW };
		const url = "https://checkout.example.test/launch";
		expect(await (await send("POST", "/checkout", body)).json()).toEqual({
			url,
		});
		expect(await (await send("POST", "/checkout", body)).json()).toEqual({
			url,
		});
		expect(createCheckout).toHaveBeenCalledTimes(1);
		const row = launchRows.at(-1) as Doc;
		expect(row).toMatchObject({ lane: "paid", place: 1, status: "held" });
		expect(createCheckout.mock.calls[0]?.[0]).toBe(row.checkoutKey as string);
	});

	it("does not list a held place, and never shows its key", async () => {
		await send("POST", "/checkout", { projectId: project(), day: TOMORROW });
		const key = String(launchRows[0]?.checkoutKey);
		const list = await (await send("GET", "/")).text();
		expect(JSON.parse(list).upcoming).toEqual([]);
		const mine = await (await send("GET", "/mine")).text();
		expect(JSON.parse(mine).launches[0]).toMatchObject({ status: "held" });
		expect(`${list}${mine}`).not.toContain(key);
	});

	it("frees a place whose checkout was not paid in time", async () => {
		fill(TOMORROW, "paid", PAID_LAUNCH_PLACES);
		const body = { projectId: project(), day: TOMORROW };
		expect((await send("POST", "/checkout", body)).status).toBe(409);
		const last = launchRows[0] as Doc;
		last.status = "held";
		last.holdExpiresAt = new Date(NOW.getTime() - 1000);
		expect((await send("POST", "/checkout", body)).status).toBe(200);
		expect(last.status).toBe("expired");
		expect(last.place).toBeUndefined();
	});

	it("gives the place back when the checkout cannot start", async () => {
		createCheckout.mockImplementationOnce(() =>
			Promise.reject(new Error("down"))
		);
		const body = { projectId: project(), day: TOMORROW };
		expect((await send("POST", "/checkout", body)).status).toBe(502);
		expect(launchRows[0]).toMatchObject({ status: "expired" });
		expect(launchRows[0]?.openFor).toBeUndefined();
		expect((await send("POST", "/checkout", body)).status).toBe(200);
	});
});

describe("moving and canceling", () => {
	it("moves to another day and frees the old place", async () => {
		const row = stored();
		const answer = await send("PATCH", `/${row._id}`, { day: LATER });
		expect(answer.status).toBe(200);
		expect(row).toMatchObject({ day: LATER, place: 1, status: "scheduled" });
	});

	it("keeps the old day when the new one is full", async () => {
		fill(LATER, "free", FREE_LAUNCH_PLACES);
		const row = stored();
		const answer = await send("PATCH", `/${row._id}`, { day: LATER });
		expect(answer.status).toBe(409);
		expect(row).toMatchObject({ day: TOMORROW, place: 1 });
	});

	it("does not move a launch whose day has started", async () => {
		const row = stored({ day: TODAY });
		const answer = await send("PATCH", `/${row._id}`, { day: LATER });
		expect((await answer.json()).reason).toBe("fixed");
	});

	it("places a paid launch without a day on the chosen one", async () => {
		const row = stored({
			day: addLaunchDays(TODAY, -3),
			lane: "paid",
			place: undefined,
			status: "unplaced",
		});
		expect((await send("PATCH", `/${row._id}`, { day: LATER })).status).toBe(
			200
		);
		expect(row).toMatchObject({ day: LATER, place: 1, status: "scheduled" });
	});

	it("is only for the owner", async () => {
		const row = stored();
		viewerId = OTHER;
		expect((await send("PATCH", `/${row._id}`, { day: LATER })).status).toBe(
			404
		);
		expect((await send("DELETE", `/${row._id}`)).status).toBe(404);
		expect(row).toMatchObject({ day: TOMORROW, status: "scheduled" });
	});

	it("cancels, twice without an error, and frees place and project", async () => {
		const projectId = project();
		const row = stored({ projectId, openFor: projectId });
		expect((await send("DELETE", `/${row._id}`)).status).toBe(200);
		expect((await send("DELETE", `/${row._id}`)).status).toBe(200);
		expect(row.status).toBe("canceled");
		const again = await send("POST", "/", { projectId, day: TOMORROW });
		expect(again.status).toBe(201);
	});

	it("gives up a paid place only when the person knows it is paid", async () => {
		const row = stored({ lane: "paid", polarOrderId: "order_1" });
		const stale = await send("DELETE", `/${row._id}`);
		expect(stale.status).toBe(409);
		expect((await stale.json()).reason).toBe("paid");
		expect(row).toMatchObject({ place: 1, status: "scheduled" });
		expect((await send("DELETE", `/${row._id}?paid=1`)).status).toBe(200);
		expect(row.status).toBe("canceled");
	});

	it("gives the last paid place to one of two people at once", async () => {
		fill(TOMORROW, "paid", PAID_LAUNCH_PLACES - 1);
		const projects = [project(), project()];
		const answers = await Promise.all(
			projects.map((projectId) =>
				send("POST", "/checkout", { projectId, day: TOMORROW })
			)
		);
		expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
		expect(createCheckout).toHaveBeenCalledTimes(1);
	});

	it("keeps a launch whose day is over", async () => {
		const row = stored({ day: addLaunchDays(TODAY, -1) });
		expect((await send("DELETE", `/${row._id}`)).status).toBe(409);
		expect(row.status).toBe("scheduled");
	});
});

describe("the launch list", () => {
	it("splits today, the next days and past days, by votes", async () => {
		const quiet = stored({ day: TODAY, place: 1 });
		const loud = stored({ day: TODAY, place: 2, likedBy: ["x", OWNER] });
		stored({ day: LATER });
		stored({ day: addLaunchDays(TODAY, -1) });
		const answer = await (await send("GET", "/")).json();
		expect(answer.today).toBe(TODAY);
		expect(answer.launches.map((item: Doc) => item.id)).toEqual([
			loud._id,
			quiet._id,
		]);
		expect(answer.launches[0]).toMatchObject({ liked: true, likeCount: 2 });
		expect(answer.upcoming.map((group: Doc) => group.day)).toEqual([LATER]);
		expect(answer.past.map((group: Doc) => group.day)).toEqual([
			addLaunchDays(TODAY, -1),
		]);
		expect(answer.older).toBeNull();
		expect(JSON.stringify(answer)).not.toContain("ownerId");
		expect(JSON.stringify(answer)).not.toContain("likedBy");
	});

	it("leaves out a project that is hidden", async () => {
		stored({ day: TODAY, projectId: project(OWNER, { ownerPublic: false }) });
		expect((await (await send("GET", "/")).json()).launches).toEqual([]);
	});

	it("pages through the past days", async () => {
		for (let back = 1; back <= LAUNCH_PAST_DAYS + 2; back += 1) {
			stored({ day: addLaunchDays(TODAY, -back) });
		}
		const first = await (await send("GET", "/")).json();
		expect(first.past).toHaveLength(LAUNCH_PAST_DAYS);
		expect(first.older).toBe(addLaunchDays(TODAY, -LAUNCH_PAST_DAYS));
		const next = await (await send("GET", `/?before=${first.older}`)).json();
		expect(next.past).toHaveLength(2);
		expect(next.older).toBeNull();
		expect((await send("GET", "/?before=soon")).status).toBe(400);
	});

	it("counts the places left on each day", async () => {
		fill(TOMORROW, "free", 4);
		const { days, paid } = await (await send("GET", "/days")).json();
		expect(paid).toBe(true);
		expect(days).toHaveLength(LAUNCH_DAYS_AHEAD + 1);
		expect(days[1]).toEqual({
			day: TOMORROW,
			freeLeft: FREE_LAUNCH_PLACES - 4,
			paidLeft: PAID_LAUNCH_PLACES,
		});
	});
});

describe("votes", () => {
	it("count one per member on the launch day, and can be taken back", async () => {
		const row = stored({ day: TODAY });
		const vote = async (body?: { liked: boolean }) =>
			await (await send("POST", `/${row._id}/like`, body)).json();
		expect(await vote()).toEqual({ liked: true, likeCount: 1 });
		expect(await vote({ liked: true })).toEqual({ liked: true, likeCount: 1 });
		expect(await vote()).toEqual({ liked: false, likeCount: 0 });
	});

	it("do not count on another day", async () => {
		for (const day of [TOMORROW, addLaunchDays(TODAY, -1)]) {
			const row = stored({ day });
			expect((await send("POST", `/${row._id}/like`)).status).toBe(409);
			expect(row.likedBy).toEqual([]);
		}
	});

	it("are refused for a held, canceled or hidden launch", async () => {
		const hidden = project(OWNER, { ownerPublic: false });
		for (const overrides of [
			{ status: "held" },
			{ status: "canceled" },
			{ projectId: hidden },
		]) {
			const row = stored({ day: TODAY, ...overrides });
			expect((await send("POST", `/${row._id}/like`)).status).toBe(404);
		}
	});
});
