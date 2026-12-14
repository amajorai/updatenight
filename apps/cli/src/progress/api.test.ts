import { describe, expect, test } from "bun:test";
import type { Fetcher } from "../api.ts";
import { createProgressApi, DraftRejectedError } from "./api.ts";

const BASE = "https://api.example.test";

interface Sent {
	readonly body: unknown;
	readonly headers: Record<string, string>;
	readonly method: string;
	readonly url: string;
}

const fakeFetch = (
	status: number,
	answer: unknown,
): { fetcher: Fetcher; sent: Sent[] } => {
	const sent: Sent[] = [];
	const fetcher: Fetcher = (input, init) => {
		sent.push({
			body: init?.body ? JSON.parse(String(init.body)) : undefined,
			headers: (init?.headers ?? {}) as Record<string, string>,
			method: init?.method ?? "GET",
			url: String(input),
		});
		return Promise.resolve(Response.json(answer, { status }));
	};
	return { fetcher, sent };
};

const DRAFT = {
	body: "Shipped the CSV export for billing.",
	createdAt: "2026-12-14T09:00:00.000Z",
	id: "d1",
	project: "billing",
	source: "cli",
};

describe("createProgressApi", () => {
	test("creates a draft with the bearer token", async () => {
		const { fetcher, sent } = fakeFetch(201, { draft: DRAFT });
		const api = createProgressApi({ baseUrl: BASE, fetcher, token: "t1" });

		expect(await api.create(DRAFT.body, "billing")).toEqual(DRAFT as never);
		expect(sent[0]).toEqual({
			body: { body: DRAFT.body, project: "billing", source: "cli" },
			headers: {
				accept: "application/json",
				authorization: "Bearer t1",
				"content-type": "application/json",
			},
			method: "POST",
			url: `${BASE}/api/progress-drafts`,
		});
	});

	test("approves with or without edited text", async () => {
		const { fetcher, sent } = fakeFetch(201, {
			postId: "p1",
			postUrl: "https://updatenight.example/posts/p1",
		});
		const api = createProgressApi({ baseUrl: BASE, fetcher, token: "t1" });

		await api.approve("d1");
		await api.approve("d/2", "Edited text for the post.");
		expect(sent.map((call) => [call.url, call.body])).toEqual([
			[`${BASE}/api/progress-drafts/d1/approve`, {}],
			[
				`${BASE}/api/progress-drafts/d%2F2/approve`,
				{ body: "Edited text for the post." },
			],
		]);
	});

	test("turns a 422 into the reasons the draft was refused", async () => {
		const { fetcher } = fakeFetch(422, {
			error: "draft-rejected",
			message: "Drop the hype.",
			problems: [{ code: "hype", message: "Drop the hype." }],
		});
		const api = createProgressApi({ baseUrl: BASE, fetcher, token: "t1" });
		const error = await api.create("x", null).catch((caught) => caught);

		expect(error).toBeInstanceOf(DraftRejectedError);
		expect((error as DraftRejectedError).problems).toEqual([
			{ code: "hype", message: "Drop the hype." },
		]);
	});

	test("explains an expired sign-in and other refusals", async () => {
		const expired = createProgressApi({
			baseUrl: BASE,
			fetcher: fakeFetch(401, { error: "Unauthorized" }).fetcher,
			token: "t1",
		});
		await expect(expired.list()).rejects.toThrow("Run un login");

		const noProfile = createProgressApi({
			baseUrl: BASE,
			fetcher: fakeFetch(409, {
				error: "no-profile",
				message: "Set up a public profile first.",
			}).fetcher,
			token: "t1",
		});
		await expect(noProfile.create("x", null)).rejects.toThrow(
			"Set up a public profile first.",
		);
	});
});
