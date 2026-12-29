import { describe, expect, it } from "bun:test";
import {
	advisoriesUrl,
	fetchAdvisoryPage,
	nextPageUrl,
	readAdvisory,
} from "./github-advisories.ts";
import { fetchExploited } from "./known-exploited.ts";

const raw = {
	ghsa_id: "GHSA-ab12-cd34-ef56",
	cve_id: "CVE-2026-12345",
	summary: "Acme editor runs code from a file name",
	description: "### Impact\nA file name can run code.",
	severity: "high",
	source_code_location: "https://github.com/Acme/Editor",
	references: [
		"https://acme.test/advisory",
		"javascript:alert(1)",
		"https://acme.test/advisory",
	],
	published_at: "2026-12-01T10:00:00Z",
	updated_at: "2026-12-02T10:00:00Z",
	withdrawn_at: null,
	vulnerabilities: [
		{
			package: { ecosystem: "npm", name: "acme-editor" },
			vulnerable_version_range: "< 1.2.3",
			first_patched_version: "1.2.3",
		},
		{
			package: { ecosystem: "brand-new", name: "acme" },
			vulnerable_version_range: null,
			first_patched_version: null,
		},
		{ package: null },
	],
	cvss_severities: {
		cvss_v3: { score: 8.1, vector_string: "x" },
		cvss_v4: { score: 0, vector_string: null },
	},
};

describe("an advisory of the feed", () => {
	it("becomes plain fields", () => {
		expect(readAdvisory(raw)).toEqual({
			cveId: "CVE-2026-12345",
			ghsaId: "GHSA-ab12-cd34-ef56",
			packages: [
				{
					affected: "< 1.2.3",
					ecosystem: "npm",
					fixed: "1.2.3",
					name: "acme-editor",
				},
				{ affected: "", ecosystem: "other", fixed: "", name: "acme" },
			],
			publishedAt: new Date("2026-12-01T10:00:00Z"),
			references: ["https://acme.test/advisory"],
			score: 8.1,
			severity: "high",
			sourceRepo: "https://github.com/acme/editor",
			summary: "A file name can run code.",
			title: "Acme editor runs code from a file name",
			updatedAt: new Date("2026-12-02T10:00:00Z"),
			withdrawnAt: null,
		});
	});

	it("may lack everything that can be missing", () => {
		const read = readAdvisory({
			...raw,
			cve_id: null,
			cvss_severities: null,
			description: null,
			references: null,
			severity: "terrible",
			source_code_location: "",
			vulnerabilities: null,
		});
		expect(read).toMatchObject({
			cveId: null,
			packages: [],
			references: [],
			score: null,
			severity: "unknown",
			sourceRepo: null,
			summary: "",
		});
	});

	it("says when it was taken back", () => {
		const read = readAdvisory({ ...raw, withdrawn_at: "2026-12-03T00:00:00Z" });
		expect(read?.withdrawnAt).toEqual(new Date("2026-12-03T00:00:00Z"));
	});

	it("is left out when its id or dates are wrong", () => {
		expect(readAdvisory({ ...raw, ghsa_id: "../../x" })).toBeNull();
		expect(readAdvisory({ ...raw, updated_at: "soon" })).toBeNull();
		expect(readAdvisory("text")).toBeNull();
	});
});

describe("a page of advisories", () => {
	const url = advisoriesUrl(new Date("2026-12-01T00:00:00.000Z"));

	it("asks for the changes since a time, oldest first", () => {
		const { searchParams } = new URL(url);
		expect(searchParams.get("updated")).toBe(">=2026-12-01T00:00:00Z");
		expect(searchParams.get("sort")).toBe("updated");
		expect(searchParams.get("direction")).toBe("asc");
		expect(searchParams.get("type")).toBe("reviewed");
	});

	it("is read, and what cannot be read is counted", async () => {
		const next = "https://api.github.com/advisories?after=abc";
		let headers: Headers | undefined;
		const page = await fetchAdvisoryPage(url, "token", (_, init) => {
			headers = new Headers(init.headers);
			return Promise.resolve(
				Response.json([raw, { nonsense: true }], {
					headers: { link: `<${next}>; rel="next"` },
				})
			);
		});
		expect(page).toMatchObject({ next, ok: true, skipped: 1 });
		expect(headers?.get("authorization")).toBe("Bearer token");
	});

	it("follows a next link to the same list only", () => {
		expect(nextPageUrl('<https://evil.test/a>; rel="next"')).toBeNull();
		expect(
			nextPageUrl('<https://api.github.com/advisories?a=1>; rel="prev"')
		).toBeNull();
		expect(nextPageUrl(null)).toBeNull();
	});

	it("says when GitHub answers again after its limit", async () => {
		const page = await fetchAdvisoryPage(url, null, () =>
			Promise.resolve(
				new Response("limit", {
					headers: {
						"x-ratelimit-remaining": "0",
						"x-ratelimit-reset": "1800000000",
					},
					status: 403,
				})
			)
		);
		expect(page).toEqual({
			ok: false,
			reason: "GitHub answered 403",
			retryAt: new Date(1_800_000_000_000),
		});
	});

	it("is a failure without an answer or a list", async () => {
		const down = await fetchAdvisoryPage(url, null, () =>
			Promise.reject(new TypeError("no network"))
		);
		expect(down).toMatchObject({ ok: false, retryAt: null });
		const odd = await fetchAdvisoryPage(url, null, () =>
			Promise.resolve(Response.json({ message: "hi" }))
		);
		expect(odd.ok).toBe(false);
	});
});

describe("the list of CISA", () => {
	it("gives the CVE numbers and the tag for the next time", async () => {
		const answer = await fetchExploited(null, () =>
			Promise.resolve(
				Response.json(
					{
						vulnerabilities: [
							{ cveID: "CVE-2026-1000" },
							{ cveID: "CVE-2026-1000" },
							{ cveID: "nonsense" },
						],
					},
					{ headers: { etag: '"1"' } }
				)
			)
		);
		expect(answer).toEqual({
			etag: '"1"',
			ids: ["CVE-2026-1000"],
			status: "changed",
		});
	});

	it("is not sent again when it has not changed", async () => {
		let asked: string | null = null;
		const answer = await fetchExploited('"1"', (_, init) => {
			asked = new Headers(init.headers).get("if-none-match");
			return Promise.resolve(new Response(null, { status: 304 }));
		});
		expect(answer).toEqual({ status: "unchanged" });
		expect(asked as string | null).toBe('"1"');
	});

	it("is a failure when it is empty or away", async () => {
		const empty = await fetchExploited(null, () =>
			Promise.resolve(Response.json({ vulnerabilities: [] }))
		);
		expect(empty.status).toBe("failed");
		const away = await fetchExploited(null, () =>
			Promise.resolve(new Response("", { status: 503 }))
		);
		expect(away).toEqual({ reason: "CISA answered 503", status: "failed" });
	});
});
