import { describe, expect, test } from "bun:test";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { GET as personCard } from "./person/[handle]/route";
import { GET as projectCard } from "./project/[id]/route";

const { answer, calls } = fakeFetch({ serverUrl: "https://api.example.test" });

const project = {
	category: "Developer tools",
	id: "6750aa11bb22cc33dd44ee66",
	owner: { handle: "mei", name: "Mei Tan" },
	tagline: "Changelogs that write themselves",
	title: "Patchnote",
};

const person = {
	posts: [],
	profile: {
		displayName: "Mei Tan",
		handle: "mei",
		headline: "Designs developer tools in Singapore",
	},
	projects: [project],
	replies: [],
};

async function expectJpeg(res: Response) {
	expect(res.status).toBe(200);
	expect(res.headers.get("content-type")).toBe("image/jpeg");
	const bytes = new Uint8Array(await res.arrayBuffer());
	expect([...bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
}

describe("GET /og/project/[id]", () => {
	const get = (id: string) =>
		projectCard(new Request(`https://app.test/og/project/${id}`), {
			params: Promise.resolve({ id }),
		});

	test("draws the project as a JPEG from the public API", async () => {
		answer(() => Response.json(project));
		await expectJpeg(await get(project.id));
		expect(calls.map((call) => call.url)).toEqual([
			`https://api.example.test/api/community/projects/${project.id}`,
		]);
	});

	test("an id with a path in it never reaches the API", async () => {
		answer(() => Response.json(project));
		await expect(get("../people/mei")).rejects.toThrow();
		expect(calls).toEqual([]);
	});

	test("a project the API does not have is a 404", async () => {
		answer(() => new Response("{}", { status: 404 }));
		await expect(get(project.id)).rejects.toThrow();
	});
});

describe("GET /og/person/[handle]", () => {
	const get = (handle: string) =>
		personCard(new Request(`https://app.test/og/person/${handle}`), {
			params: Promise.resolve({ handle }),
		});

	test("draws the builder as a JPEG from the public API", async () => {
		answer(() => Response.json(person));
		await expectJpeg(await get("mei"));
		expect(calls.map((call) => call.url)).toEqual([
			"https://api.example.test/api/community/people/mei",
		]);
	});

	test("both cards read the current data, not a kept answer", async () => {
		answer(() => Response.json(person));
		await get("mei");
		expect(calls[0]?.init).toMatchObject({ next: { revalidate: 0 } });
		answer(() => Response.json(project));
		await projectCard(new Request("https://app.test/og/project/x"), {
			params: Promise.resolve({ id: project.id }),
		});
		expect(calls[0]?.init).toMatchObject({ next: { revalidate: 0 } });
	});

	test("draws a builder with no headline and no projects", async () => {
		answer(() =>
			Response.json({
				...person,
				profile: { ...person.profile, headline: "" },
				projects: [],
			})
		);
		await expectJpeg(await get("mei"));
	});

	test("a handle with a path in it never reaches the API", async () => {
		answer(() => Response.json(person));
		await expect(get("mei/../../admin")).rejects.toThrow();
		expect(calls).toEqual([]);
	});

	test("a person the API does not have is a 404", async () => {
		answer(() => new Response("{}", { status: 404 }));
		await expect(get("nobody")).rejects.toThrow();
	});
});
