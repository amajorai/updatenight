import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import {
	type ProfileImportResult,
	RESUME_MAX_BYTES,
} from "@updatenight/types/profile-import";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Suggestions for a profile from GitHub, links and a resume: who may ask,
// what is asked of other sites, and that nothing is stored.

type Viewer = AppEnv["Variables"]["user"];
const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;

const budgets = fakeBudgetDatabase();
mock.module("@updatenight/db", () => ({
	connectMongo: budgets.connectMongo,
	View: budgets.View,
}));

let accounts: { accountId: string; providerId: string }[] = [];
const findAccounts = mock(async (_userId: string) => accounts);
mock.module("@updatenight/auth", () => ({
	auth: { $context: Promise.resolve({ internalAdapter: { findAccounts } }) },
}));

let pages: Record<string, string> = {};
const fetchPreview = mock((url: string) => {
	const page = pages[url];
	return page === undefined
		? Promise.reject(new Error("Preview destination is not public"))
		: Promise.resolve(page);
});
const preview = await import("@updatenight/api/preview");
mock.module("@updatenight/api/preview", () => ({ ...preview, fetchPreview }));

const { profileImportRoutes } = await import("./profile-import-routes.ts");

const session = { viewer: ADA as Viewer };
const app = appWithViewer(
	"/community",
	profileImportRoutes,
	() => session.viewer
);

function send(method: string, path = "", body?: unknown) {
	return app.request(
		`/community/profile/import${path}`,
		jsonInit(method, body)
	);
}

function sendFile(content: string, name = "resume.txt") {
	const form = new FormData();
	form.append("file", new File([content], name));
	return app.request("/community/profile/import/resume", {
		body: form,
		method: "POST",
	});
}

const realFetch = globalThis.fetch;
const realSwitch = process.env.RESUME_IMPORT_ENABLED;
const realToken = process.env.GITHUB_PUBLIC_TOKEN;
let github: Record<string, unknown> = {};
const githubFetch = mock((url: string, _init?: RequestInit) => {
	const body = github[url];
	if (body instanceof Response) {
		return Promise.resolve(body);
	}
	return Promise.resolve(
		body === undefined
			? new Response("{}", { status: 404 })
			: Response.json(body)
	);
});

function restore(name: string, value: string | undefined) {
	if (value === undefined) {
		delete process.env[name];
	} else {
		process.env[name] = value;
	}
}

beforeEach(() => {
	budgets.reset();
	session.viewer = ADA;
	accounts = [];
	pages = {};
	github = {};
	findAccounts.mockClear();
	fetchPreview.mockClear();
	githubFetch.mockClear();
	process.env.RESUME_IMPORT_ENABLED = "true";
	process.env.GITHUB_PUBLIC_TOKEN = "fixture-public-credential";
	globalThis.fetch = githubFetch as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	restore("RESUME_IMPORT_ENABLED", realSwitch);
	restore("GITHUB_PUBLIC_TOKEN", realToken);
});

const USER = {
	bio: "Builds compilers",
	blog: "ada.example",
	email: "secret@example.test",
	html_url: "https://github.com/ada",
	location: "London",
	login: "ada",
	name: "Ada Lovelace",
};
const REPO = {
	archived: false,
	description: "An engine",
	fork: false,
	homepage: "",
	html_url: "https://github.com/ada/engine",
	language: "Rust",
	license: { key: "mit" },
	name: "engine",
	private: false,
	stargazers_count: 5,
	topics: ["compiler"],
};

describe("GET /profile/import", () => {
	it("says which sources the member can use", async () => {
		accounts = [{ accountId: "42", providerId: "github" }];
		const response = await send("GET");
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toContain("no-store");
		expect(await response.json()).toEqual({
			github: { linked: true },
			resume: true,
		});
		expect(findAccounts).toHaveBeenCalledWith("user-1");
	});

	it("shows the resume as off unless the switch is exactly true", async () => {
		process.env.RESUME_IMPORT_ENABLED = "1";
		expect(await (await send("GET")).json()).toEqual({
			github: { linked: false },
			resume: false,
		});
	});
});

describe("who may import", () => {
	it("refuses a visitor everywhere and asks no other site", async () => {
		session.viewer = null;
		const answers = await Promise.all([
			send("GET"),
			send("POST", "/github", { username: "ada" }),
			send("POST", "/links", { links: ["https://a.example"] }),
			sendFile("Ada"),
		]);
		expect(answers.map((answer) => answer.status)).toEqual([
			401, 401, 401, 401,
		]);
		expect(githubFetch).not.toHaveBeenCalled();
		expect(fetchPreview).not.toHaveBeenCalled();
	});

	it("stops after twenty imports in an hour", async () => {
		pages = { "https://a.example/": "<title>A</title>" };
		const statuses: number[] = [];
		for (let count = 0; count < 21; count++) {
			const response = await send("POST", "/links", {
				links: ["https://a.example"],
			});
			statuses.push(response.status);
		}
		expect(statuses.slice(0, 20).every((status) => status === 200)).toBe(true);
		expect(statuses[20]).toBe(429);
		expect(fetchPreview).toHaveBeenCalledTimes(20);
	});
});

describe("POST /profile/import/github", () => {
	it("gives only profile text for a typed user name", async () => {
		github = { "https://api.github.com/users/ada": USER };
		const response = await send("POST", "/github", { username: "ada" });
		const body = await response.json();
		expect(response.status).toBe(200);
		expect(body).toEqual({
			fields: [
				{ field: "displayName", source: "GitHub", value: "Ada Lovelace" },
				{ field: "headline", source: "GitHub", value: "Builds compilers" },
				{ field: "location", source: "GitHub", value: "London" },
				{
					field: "websiteUrl",
					source: "GitHub",
					value: "https://ada.example/",
				},
			],
			projects: [],
		});
		expect(JSON.stringify(body)).not.toContain("secret@");
		expect(githubFetch).toHaveBeenCalledTimes(1);
	});

	it("adds the public repositories of the linked account", async () => {
		accounts = [{ accountId: "42", providerId: "github" }];
		github = {
			"https://api.github.com/user/42": USER,
			"https://api.github.com/users/ada/repos?type=owner&sort=pushed&per_page=100":
				[
					REPO,
					{ ...REPO, name: "liked", stargazers_count: 9 },
					{ ...REPO, name: "forked", fork: true },
					{ ...REPO, name: "old", archived: true },
					{ ...REPO, name: "hidden", private: true },
				],
		};
		const body = (await (
			await send("POST", "/github", {})
		).json()) as ProfileImportResult;
		expect(body.projects.map((project) => project.title)).toEqual([
			"liked",
			"engine",
		]);
		expect(body.projects[1]).toEqual({
			category: "Open source",
			description: "An engine",
			source: "GitHub",
			sourceUrl: "https://github.com/ada/engine",
			tagline: "An engine",
			tags: ["Rust", "compiler"],
			title: "engine",
			type: "open-source",
		});
		expect(body.fields.at(-1)).toMatchObject({
			field: "skills",
			value: "Rust",
		});
		const headers = githubFetch.mock.calls[0]?.[1]?.headers;
		expect(headers).toMatchObject({
			Authorization: "Bearer fixture-public-credential",
		});
	});

	it("finds a popular repository on a later page, and keeps what it read", async () => {
		accounts = [{ accountId: "42", providerId: "github" }];
		const list =
			"https://api.github.com/users/ada/repos?type=owner&sort=pushed&per_page=100";
		const forks = Array.from({ length: 100 }, () => ({ ...REPO, fork: true }));
		github = {
			"https://api.github.com/user/42": USER,
			[list]: forks,
			[`${list}&page=2`]: [
				{ ...REPO, name: "famous", stargazers_count: 900 },
				...forks.slice(1),
			],
			[`${list}&page=3`]: new Response("{}", { status: 502 }),
		};
		const response = await send("POST", "/github", {});
		expect(response.status).toBe(200);
		const body = (await response.json()) as ProfileImportResult;
		expect(body.projects.map((project) => project.title)).toEqual(["famous"]);
		expect(githubFetch).toHaveBeenCalledTimes(4);
	});

	it("asks to connect GitHub without a linked account", async () => {
		accounts = [{ accountId: "9", providerId: "google" }];
		const response = await send("POST", "/github", {});
		expect(response.status).toBe(409);
		expect(githubFetch).not.toHaveBeenCalled();
	});

	it("refuses a name that is no GitHub user name", async () => {
		for (const username of ["../orgs/x", "a--b", "-a", "a".repeat(40)]) {
			const response = await send("POST", "/github", { username });
			expect(response.status).toBe(400);
		}
		expect(githubFetch).not.toHaveBeenCalled();
	});

	it("tells an unknown name from a busy GitHub", async () => {
		const missing = await send("POST", "/github", { username: "nobody" });
		expect(missing.status).toBe(404);
		const limits = [
			{ headers: { "x-ratelimit-remaining": "0" }, status: 403 },
			{ headers: { "retry-after": "60" }, status: 403 },
			{ status: 429 },
		];
		for (const limit of limits) {
			githubFetch.mockClear();
			github = {
				"https://api.github.com/users/ada": new Response("{}", limit),
			};
			const busy = await send("POST", "/github", { username: "ada" });
			expect(busy.status).toBe(503);
			expect(await busy.text()).toContain("GitHub is busy");
			expect(githubFetch).toHaveBeenCalledTimes(1);
		}
	});

	it("reads a profile without the token when GitHub refuses the token", async () => {
		for (const status of [401, 403]) {
			githubFetch.mockClear();
			githubFetch.mockImplementationOnce(() =>
				Promise.resolve(
					new Response("{}", {
						headers: { "x-ratelimit-remaining": "4999" },
						status,
					})
				)
			);
			github = { "https://api.github.com/users/ada": USER };
			const response = await send("POST", "/github", { username: "ada" });
			expect(response.status).toBe(200);
			expect(githubFetch).toHaveBeenCalledTimes(2);
			const [first, second] = githubFetch.mock.calls.map(
				([, init]) => init?.headers
			);
			expect(first).toHaveProperty("Authorization");
			expect(second).not.toHaveProperty("Authorization");
		}
	});

	it("does not call GitHub busy when it refuses for good", async () => {
		github = {
			"https://api.github.com/users/ada": new Response("{}", { status: 403 }),
		};
		const refused = await send("POST", "/github", { username: "ada" });
		expect(refused.status).toBe(502);
		expect(await refused.text()).toContain("does not let us read");
		expect(githubFetch).toHaveBeenCalledTimes(2);

		delete process.env.GITHUB_PUBLIC_TOKEN;
		githubFetch.mockClear();
		const open = await send("POST", "/github", { username: "ada" });
		expect(open.status).toBe(502);
		expect(githubFetch).toHaveBeenCalledTimes(1);
	});
});

describe("POST /profile/import/links", () => {
	it("suggests a project for a site and reports a link it could not read", async () => {
		pages = {
			"https://orchid.example/":
				'<meta property="og:title" content="Orchid"><meta name="description" content="Plan your week">',
		};
		const response = await send("POST", "/links", {
			links: ["orchid.example", "https://www.linkedin.com/in/ada"],
		});
		expect(await response.json()).toEqual({
			failed: ["https://www.linkedin.com/in/ada"],
			fields: [
				{
					field: "websiteUrl",
					source: "orchid.example",
					value: "https://orchid.example/",
				},
				{
					field: "websiteUrl",
					source: "linkedin.com",
					value: "https://www.linkedin.com/in/ada",
				},
			],
			projects: [
				{
					category: "Website",
					demoUrl: "https://orchid.example/",
					description: "Plan your week",
					source: "orchid.example",
					tagline: "Plan your week",
					tags: [],
					title: "Orchid",
					type: "website",
				},
			],
		});
	});

	it("takes one to five web addresses", async () => {
		const bodies = [
			{ links: [] },
			{ links: ["javascript:alert(1)"] },
			{ links: ["https://user:pass@a.example"] },
			{ links: Array.from({ length: 6 }, (_, at) => `https://${at}.example`) },
		];
		for (const body of bodies) {
			expect((await send("POST", "/links", body)).status).toBe(400);
		}
		expect(fetchPreview).not.toHaveBeenCalled();
	});
});

describe("POST /profile/import/resume", () => {
	it("is not there while the switch is off", async () => {
		process.env.RESUME_IMPORT_ENABLED = "false";
		expect((await sendFile("Ada Lovelace")).status).toBe(404);
		delete process.env.RESUME_IMPORT_ENABLED;
		expect((await sendFile("Ada Lovelace")).status).toBe(404);
	});

	it("reads a text resume", async () => {
		const response = await sendFile("Ada Lovelace\nSoftware Engineer");
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toContain("no-store");
		expect(await response.json()).toEqual({
			fields: [
				{ field: "displayName", source: "Resume", value: "Ada Lovelace" },
				{ field: "headline", source: "Resume", value: "Software Engineer" },
			],
			projects: [],
		});
	});

	it("refuses a missing, wrong or too large file", async () => {
		const empty = await app.request("/community/profile/import/resume", {
			body: new FormData(),
			method: "POST",
		});
		expect(empty.status).toBe(400);
		expect((await sendFile("PK\u0003\u0004", "resume.pdf")).status).toBe(415);
		expect((await sendFile("a".repeat(RESUME_MAX_BYTES + 1))).status).toBe(413);
	});
});
