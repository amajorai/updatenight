// The people, the post and the answers behind mentions.browser.mjs.

import { seedPublicProfile } from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

export const POST_ID = "c0ffee000000000000000001";

const person = (handle, displayName, hint, followed = false) => ({
	accountType: "builder",
	displayName,
	followed,
	handle,
	hint,
	image: null,
});
/** As the API gives them, best match first. */
const PEOPLE = [
	person("ada", "Ada Lovelace", "Writes the first programs", true),
	person("adam-stone", "Adam Stone", "Builds small robots"),
	person("grace-h", "Grace Hopper", "Finds the bugs"),
	person("li-lei", "李雷", "Makes tools for writers"),
];
export const ADA = "[@Ada Lovelace](user://ada)";
export const GRACE = "[@Grace Hopper](user://grace-h)";

const fits = (one, q) =>
	one.handle.startsWith(q) || one.displayName.toLowerCase().includes(q);

/** The two addresses mentions read, answered a little late as on the web. */
export async function answerPeople(page) {
	await page.route("**/api/community/mentions**", async (route) => {
		const q = new URL(route.request().url()).searchParams.get("q") ?? "";
		await new Promise((resolve) => setTimeout(resolve, 60));
		await route
			.fulfill({
				json: {
					people: PEOPLE.filter((one) => fits(one, q.toLowerCase())),
					q,
				},
			})
			// The page may have dropped the question by now.
			.catch(() => undefined);
	});
	await page.route("**/api/community/people/*", async (route) => {
		const handle = new URL(route.request().url()).pathname.split("/").at(-1);
		const found = PEOPLE.find((one) => one.handle === handle);
		await route.fulfill({
			json: found
				? {
						posts: [],
						profile: {
							...seedPublicProfile,
							bio: `The story of ${found.displayName}. `.repeat(12),
							displayName: found.displayName,
							handle,
							headline: found.hint,
						},
						projects: [],
					}
				: { error: "Profile not found" },
			status: found ? 200 : 404,
		});
	});
}

/** One saved post, by the member who looks at it. */
export function seedPost(body) {
	state.communityPosts = [
		{
			author: { handle: "regression-builder", name: "Regression Builder" },
			body,
			createdAt: new Date().toISOString(),
			id: POST_ID,
			likeCount: 0,
			liked: false,
			replyCount: 0,
			replyToId: null,
			rootId: null,
			tags: [],
			target: null,
			type: "build-update",
		},
	];
}

/** Saves an edit, which the shared mock server does not know. */
export async function takeEdits(page) {
	await page.route(`**/api/community/posts/${POST_ID}`, async (route) => {
		if (route.request().method() !== "PATCH") {
			await route.fallback();
			return;
		}
		const post = {
			...state.communityPosts[0],
			...route.request().postDataJSON(),
		};
		state.communityPosts = [post];
		await route.fulfill({ json: { post } });
	});
}
