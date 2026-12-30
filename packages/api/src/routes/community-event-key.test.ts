import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryId, memoryModel } from "../../test-fixtures/memory-model.ts";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// One sending lists one event: the form sends the same key again when the
// answer to the first try was lost. The store holds the unique index on the
// organizer and the key.

const budgets = fakeBudgetDatabase();
const events = memoryModel([], { participantIds: [], status: "published" });
const profiles = memoryModel([]);

function createEvent(doc: Doc) {
	const taken = events.rows.some(
		(row) =>
			doc.eventKey !== undefined &&
			row.eventKey === doc.eventKey &&
			row.organizerId === doc.organizerId
	);
	return taken
		? Promise.reject(
				Object.assign(new Error("E11000 duplicate key error"), {
					code: 11_000,
				})
			)
		: events.create(doc);
}

mock.module("@updatenight/db", () => ({
	BuilderProfile: profiles,
	BuildEvent: { ...events, create: createEvent },
	connectMongo: budgets.connectMongo,
	View: budgets.View,
}));

const { community } = await import("./community.ts");

type Viewer = AppEnv["Variables"]["user"];
const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const BEN = { id: "user-2", email: "ben@example.test", name: "Ben" } as Viewer;
const session = { viewer: ADA as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

const KEY = "00000000-0000-4000-8000-000000000001";
const OTHER_KEY = "00000000-0000-4000-8000-000000000002";
const DAY = 86_400_000;

async function list(more: object = {}) {
	const response = await app.request(
		"/community/events",
		jsonInit("POST", {
			description: "Build something in a weekend.",
			endsAt: new Date(Date.now() + 2 * DAY).toISOString(),
			mode: "online",
			startsAt: new Date(Date.now() + DAY).toISOString(),
			title: "Weekend build",
			type: "hackathon",
			...more,
		})
	);
	return { body: await response.json(), status: response.status };
}

beforeEach(() => {
	events.rows.length = 0;
	profiles.rows.length = 0;
	budgets.reset();
	session.viewer = ADA;
	for (const [userId, handle] of [
		["user-1", "ada"],
		["user-2", "ben"],
	]) {
		profiles.rows.push({
			_id: memoryId(),
			displayName: handle,
			handle,
			isPublic: true,
			userId,
		});
	}
});

describe("listing an event again with the same key", () => {
	it("answers with the first event and writes nothing", async () => {
		const first = await list({ eventKey: KEY });
		const spent = budgets.globalCount("community-event");
		const again = await list({ eventKey: KEY });

		expect(first.status).toBe(201);
		expect(again).toEqual({ body: first.body, status: 200 });
		expect(events.rows).toHaveLength(1);
		expect(budgets.globalCount("community-event")).toBe(spent);
	});

	it("still finds it when the event has started meanwhile", async () => {
		const first = await list({ eventKey: KEY });
		const again = await list({
			eventKey: KEY,
			startsAt: new Date(Date.now() - 1000).toISOString(),
		});

		expect(again).toEqual({ body: first.body, status: 200 });
	});

	it("lists one event when both tries arrive at once", async () => {
		const answers = await Promise.all([
			list({ eventKey: KEY }),
			list({ eventKey: KEY }),
		]);

		expect(events.rows).toHaveLength(1);
		expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 201]);
		expect(answers[0]?.body.id).toBe(answers[1]?.body.id);
	});
});

describe("the key of an event", () => {
	it("is of one person, and another key is another event", async () => {
		await list({ eventKey: KEY });
		expect((await list({ eventKey: OTHER_KEY })).status).toBe(201);
		session.viewer = BEN;
		expect((await list({ eventKey: KEY })).status).toBe(201);
		expect(events.rows).toHaveLength(3);
	});

	it("may be left out, and then every try is an event", async () => {
		expect((await list()).status).toBe(201);
		expect((await list()).status).toBe(201);
		expect(events.rows).toHaveLength(2);
		expect(events.rows[0]).not.toHaveProperty("eventKey");
	});

	it("has to be a key", async () => {
		expect((await list({ eventKey: "again" })).status).toBe(400);
		expect(events.rows).toEqual([]);
	});
});
