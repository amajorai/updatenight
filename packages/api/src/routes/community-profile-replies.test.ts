import { beforeEach, describe, expect, it, mock } from "bun:test";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import { NEWS_ID, threadStore } from "../../test-fixtures/thread-store.ts";
import type { AppEnv } from "../types.ts";

// The replies on a person's page, each under what it answers, for a visitor
// and for somebody who reported posts.

const store = threadStore();
const { reports } = store;

mock.module("@updatenight/db", () => store.database);

const { community } = await import("./community.ts");

type Viewer = AppEnv["Variables"]["user"];
const session = { viewer: null as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const BEN = { id: "user-2", email: "ben@example.test", name: "Ben" } as Viewer;

async function send(method: string, path: string, body?: unknown) {
	const response = await app.request(`/community${path}`, {
		method,
		...(body === undefined
			? {}
			: {
					body: JSON.stringify(body),
					headers: { "Content-Type": "application/json" },
				}),
	});
	const text = await response.text();
	return { body: text ? JSON.parse(text) : null, status: response.status };
}

async function post(body: Record<string, unknown>): Promise<string> {
	const answer = await send("POST", "/feed", body);
	expect(answer.status).toBe(201);
	return answer.body.id;
}

beforeEach(() => {
	store.reset();
	session.viewer = ADA;
});

describe("a profile's replies", () => {
	it("lists the person's replies under what each answers", async () => {
		const root = await post({ body: "Root" });
		session.viewer = BEN;
		const reply = await post({ body: "Nice", replyToId: root });
		const itemReply = await post({
			body: "On the news",
			target: { itemId: NEWS_ID, itemType: "news" },
		});
		const person = await send("GET", "/people/ben");
		expect(person.body.posts).toEqual([]);
		expect(person.body.replies).toEqual([
			expect.objectContaining({
				item: expect.objectContaining({ title: "A model shipped" }),
				parent: null,
				reply: expect.objectContaining({ id: itemReply }),
			}),
			expect.objectContaining({
				item: null,
				parent: expect.objectContaining({ body: "Root", id: root }),
				reply: expect.objectContaining({ id: reply }),
			}),
		]);
	});

	it("leaves out what the viewer reported, and the words above a reply", async () => {
		const root = await post({ body: "Rude words" });
		const kept = await post({ body: "Kind words" });
		session.viewer = BEN;
		const reply = await post({ body: "Nice", replyToId: root });
		const rude = await post({ body: "Rude reply", replyToId: kept });
		session.viewer = null;
		const open = await send("GET", "/people/ada");
		expect(open.body.counts.posts).toBe(2);

		session.viewer = { ...BEN, id: "user-3" } as Viewer;
		for (const targetId of [root, rude]) {
			reports.rows.push({ reporterId: "user-3", targetId, targetType: "post" });
		}
		const ada = await send("GET", "/people/ada");
		expect(ada.body.posts.map((row: { id: string }) => row.id)).toEqual([kept]);
		expect(ada.body.counts.posts).toBe(1);
		const ben = await send("GET", "/people/ben");
		expect(ben.body.counts.replies).toBe(1);
		expect(ben.body.replies).toEqual([
			expect.objectContaining({
				parent: expect.objectContaining({ gone: "unavailable", id: root }),
				reply: expect.objectContaining({ id: reply }),
			}),
		]);
		expect(JSON.stringify(ben.body)).not.toContain("Rude");
	});
});
