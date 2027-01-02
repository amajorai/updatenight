// Tools linked in public posts and showcase projects get an entry of their
// own in the directory (#248). The import is a job without a page: every scene
// runs it for real, through its cron address, and looks at what a person then
// sees. The linked sites and the model are in feature-reference-import.outside.mjs.

import assert from "node:assert/strict";
import { said, send, write } from "./feature-dock.steps.mjs";
import { asked, sitesOf } from "./feature-reference-import.outside.mjs";
import { API, mongo, mongoJson } from "./real-site.stack.mjs";

const CRON_SECRET = "made-up-for-the-test";

export const switches = {
	AI_BACKEND: "opencode",
	CRON_SECRET,
	OPENCODE_API_KEY: "made-up-for-the-test",
	REFERENCE_IMPORT_ENABLED: "true",
	// The clock of the server starts no run: prepare() says one just ran.
	REFERENCE_IMPORT_INTERVAL_HOURS: "168",
};

/** What only Wren wrote, and her name. */
const HERS = /saved my morning|wren.finder/i;

/** By a key that no other feature uses: they share the people of the site. */
const PEOPLE = {
	finder: ["Wren Finder", "wren-finder"],
	plenty: ["Pia Plenty", "pia-plenty"],
	quiet: ["Otis Quiet", "otis-quiet"],
};

export async function prepare(site) {
	mongo(
		'db.scrapejobs.insertOne({ sourceKind: "reference", stage: "reference", status: "done", inputSize: 0, extractedCount: 0, errors: [], stats: { trigger: "schedule" }, createdAt: new Date(), updatedAt: new Date(), completedAt: new Date() })'
	);
	const Person = site.people.blank.constructor;
	for (const [key, [name, handle]] of Object.entries(PEOPLE)) {
		const person = new Person(name, handle);
		await person.join();
		await person.profile();
		site.people[key] = person;
	}
	return {
		entry: mongoJson(
			'JSON.stringify(String(db.entries.findOne({ kind: "tool", status: "published" })._id))'
		),
	};
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function cron(query) {
	const answer = await fetch(`${API}/api/cron/reference-import?${query}`, {
		headers: { Connection: "close", "x-cron-secret": CRON_SECRET },
		method: "POST",
	});
	return { body: await answer.json(), status: answer.status };
}

/** One whole run of the import. The other features of this test have links too. */
async function runImport({ people }) {
	let started = await cron("limit=200");
	for (let tries = 0; started.status === 409 && tries < 60; tries++) {
		await pause(2000);
		started = await cron("limit=200");
	}
	assert.equal(started.body.ok, true, JSON.stringify(started.body));
	for (let tries = 0; tries < 120; tries++) {
		const job = await people.root.call(
			"GET",
			`/admin/jobs/${started.body.jobId}`
		);
		if (job && job.status !== "running") {
			assert.equal(job.status, "done", JSON.stringify(job.errors));
			return job;
		}
		await pause(1000);
	}
	throw new Error("the import did not end within two minutes");
}

async function post(person, body) {
	const made = await person.call("POST", "/community/feed", {
		body,
		tags: ["agents"],
		type: "discussion",
	});
	return made?.id ?? made?.post?.id;
}

/** What the database holds of these sites: their entries and their links. */
function stored(sites) {
	const hosts = JSON.stringify(sites.map((one) => one.host));
	return mongoJson(`
		const of = (url) => ${hosts}.find((host) => String(url).includes(host));
		JSON.stringify({
			entries: db.entries.find().toArray()
				.filter((one) => of(one.homepageUrl) || of(one.repoUrl))
				.map((one) => ({ from: one.source, name: one.name, slug: one.slug, status: one.status })),
			links: Object.fromEntries(db.rawsources.find().toArray()
				.filter((one) => of(one.url))
				.map((one) => [of(one.url), one.skipReason ?? one.triage?.skipReason ?? one.triage?.type ?? "waiting"])),
		})
	`);
}

/**
 * Three posts that were public and are not when the import runs: one deleted,
 * one hidden by an admin, one of a person whose profile is private by then.
 * Nobody with a private profile can write a post.
 */
async function postsNobodySees({ people }, sites) {
	const { finder: wren, plenty: pia, quiet: otis, root } = people;
	const deleted = await post(
		pia,
		`Never mind ${sites.inDeletedPost.url} then.`
	);
	const hidden = await post(
		pia,
		`Cheap coins at ${sites.inHiddenPost.url} now.`
	);
	await otis.profile();
	const closed = await post(otis, `My own notes: ${sites.inPrivatePost.url}`);
	await pia.call("DELETE", `/community/posts/${deleted}`);
	await wren.call("POST", "/reports", {
		reason: "spam",
		targetId: hidden,
		targetType: "post",
	});
	const resolved = await root.call("POST", "/admin/reports/resolve", {
		action: "hide",
		targetId: hidden,
		targetType: "post",
	});
	assert.equal(resolved?.hidden, true, JSON.stringify(resolved));
	await otis.profile({ isPublic: false });
	for (const id of [deleted, hidden, closed]) {
		assert.ok(id);
		const route = `/community/posts/${id}`;
		const opened = await wren.call("GET", route, undefined, [404]);
		assert.equal(opened?.error, "Post not found.", route);
	}
	const refused = await otis.call(
		"POST",
		"/community/feed",
		{ body: "Is this public?", tags: ["agents"], type: "discussion" },
		[409]
	);
	assert.equal(refused?.error, "Create a public profile before posting.");
}

const names = (found) => found.entries.map((one) => one.name).sort();
const askedAbout = ({ host }) =>
	asked.filter((prompt) => prompt.includes(host)).length;

const search = (words) => `/directory?q=${encodeURIComponent(words)}`;
const cardOf = (page, { slug }) =>
	page.locator(`main a[href^="/tools/${slug}"]`).first();
const nothingFor = (page, words) =>
	page.getByText(`Nothing matches "${words}" here yet.`).waitFor();

export const scenes = [
	{
		as: "finder",
		name: "a-post",
		play: async ({ open, page, shot, site, view }) => {
			const { project, tool } = sitesOf(view.name);
			await open(search(tool.name));
			assert.equal(await cardOf(page, tool).count(), 0);
			await shot("01-not-in-the-directory");

			await open("/");
			const dock = await write(
				page,
				`I read a whole night of agent runs with ${tool.url} and it saved my morning.`
			);
			await shot("02-post-with-a-link");
			await send(dock);
			await said(page, "Posted");
			await page.getByText(tool.host).first().waitFor();
			await shot("03-posted");
			await site.people.finder.call("POST", "/community/projects", {
				category: "Developer tools",
				demoUrl: project.url,
				description: `${project.name} shows every run of the night.`,
				tagline: "Every run of the night on one page",
				tags: ["agents"],
				title: project.name,
				type: "tool",
			});

			// The backfill's dry run counts both and touches nothing.
			const { body: count } = await cron("dryRun=1&backfill=1&limit=200");
			assert.equal(count.dryRun, true, JSON.stringify(count));
			assert.ok(count.newLinks >= 2, JSON.stringify(count));
			assert.ok(count.taking >= 2, JSON.stringify(count));
			assert.deepEqual(stored([tool, project]), { entries: [], links: {} });
			assert.equal(askedAbout(tool) + askedAbout(project), 0);

			const job = await runImport(site);
			assert.ok(job.extractedCount >= 2, JSON.stringify(job));
			const { entries } = stored([tool, project]);
			assert.deepEqual(names({ entries }), [project.name, tool.name].sort());
			for (const { from, status } of entries) {
				assert.equal(status, "published");
				assert.equal(from.kind, "reference");
			}
			// The model gets the page, not what Wren wrote or who she is.
			assert.ok(askedAbout(tool) > 0);
			assert.ok(!asked.some((prompt) => HERS.test(prompt)));

			for (const one of [tool, project]) {
				await open(`/tools/${one.slug}`);
				await page
					.getByRole("heading", { exact: true, level: 1, name: one.name })
					.waitFor();
				const visit = page.getByRole("link", { name: "Visit site" }).first();
				assert.ok((await visit.getAttribute("href")).startsWith(one.url));
				await page.getByText("marks every step that failed").first().waitFor();
			}
			await open(`/tools/${tool.slug}`);
			await shot("04-its-page");
			await open("/directory?type=tools");
			await cardOf(page, tool).waitFor();
			await shot("05-newest-in-the-directory");
			await open(search(tool.name));
			await cardOf(page, tool).waitFor();
			await shot("06-found-by-name");
			await cardOf(page, tool).click();
			await page.waitForURL((url) => url.pathname === `/tools/${tool.slug}`);
		},
	},
	{
		as: "finder",
		name: "a-second-run",
		play: async ({ open, page, shot, site, view }) => {
			const { tool } = sitesOf(view.name);
			const before = askedAbout(tool);
			await post(
				site.people.finder,
				`Still using ${tool.url}/?utm_source=post every morning.`
			);
			await runImport(site);
			assert.deepEqual(names(stored([tool])), [tool.name]);
			assert.equal(askedAbout(tool), before, "the model was asked again");
			await open(search(tool.name));
			await cardOf(page, tool).waitFor();
			const cards = page.locator(`main a[href^="/tools/${tool.slug}"]`);
			const pages = await cards.evaluateAll((all) =>
				all.map((one) => new URL(one.href).pathname)
			);
			assert.deepEqual([...new Set(pages)], [`/tools/${tool.slug}`]);
			await shot("07-still-one");
		},
	},
	{
		as: "finder",
		name: "never-an-entry",
		play: async ({ open, page, shot, site, view }) => {
			const { finder: wren, plenty: pia } = site.people;
			const sites = sitesOf(view.name);
			const { article, broken, dead, shop } = sites;
			const own = [
				sites.inDeletedPost,
				sites.inHiddenPost,
				sites.inLibrary,
				sites.inPrivatePost,
				sites.inStack,
			];
			await postsNobodySees(site, sites);
			const saved = await wren.call("POST", "/me/library/items", {
				note: "",
				source: "popup",
				tags: [],
				title: sites.inLibrary.name,
				type: "tool",
				url: sites.inLibrary.url,
			});
			assert.equal(saved?.created, true, JSON.stringify(saved));
			const stack = await wren.call("POST", "/stacks", {
				description: `With ${sites.inStack.url} next to it.`,
				items: [{ id: site["reference-import"].entry, kind: "tool" }],
				listed: false,
				title: `Only for me ${view.name}`,
			});
			assert.ok(stack);
			await post(wren, `Read ${article.url} and got ${shop.url} for the team.`);
			await post(wren, `Does ${dead.url} still work for anybody?`);
			await post(pia, `Is ${broken.url} down for you too?`);

			await runImport(site);
			const all = [...own, article, broken, dead, shop];
			const { entries, links } = stored(all);
			assert.deepEqual(entries, []);
			assert.deepEqual(links, {
				[article.host]: "an article, not a tool",
				[broken.host]: "page unreadable and nothing was shared about it",
				[dead.host]: "dead link",
				[shop.host]: "not relevant to builders",
			});
			for (const one of [...own, broken, dead]) {
				assert.equal(askedAbout(one), 0, `the model saw ${one.name}`);
			}
			// None of them is tried again.
			const before = asked.length;
			await runImport(site);
			assert.deepEqual(stored(all), { entries, links });
			assert.equal(
				asked.slice(before).some((one) => one.includes(article.host)),
				false
			);

			await open(search(sites.inPrivatePost.name));
			assert.equal(await cardOf(page, sites.inPrivatePost).count(), 0);
			await shot("08-private-post");
			await open(search("Teapots"));
			await nothingFor(page, "Teapots");
			await shot("09-not-a-tool");
		},
	},
	{
		as: "plenty",
		name: "three-per-person",
		play: async ({ open, page, shot, site, view }) => {
			const { five, many } = sitesOf(view.name);
			await post(
				site.people.plenty,
				`My five for the night: ${five.map((one) => one.url).join(" and ")}`
			);
			await runImport(site);
			const first = names(stored(five));
			assert.deepEqual(
				first,
				five.slice(0, 3).map((one) => one.name)
			);
			await open(search(many));
			for (const [at, one] of five.entries()) {
				assert.equal((await cardOf(page, one).count()) > 0, at < 3, one.name);
			}
			await shot("10-three-of-five");
			// The other two wait for the next run.
			await runImport(site);
			assert.deepEqual(
				names(stored(five)),
				five.map((one) => one.name)
			);
			await open(search(many));
			await cardOf(page, five[4]).waitFor();
			await shot("11-all-five-after-the-next-run");
		},
	},
	{
		as: "root",
		name: "admin",
		play: async ({ open, page, shot }) => {
			await open("/admin");
			const row = page.getByText("Links in posts", { exact: true }).first();
			await row.scrollIntoViewIfNeeded();
			await shot("12-overview");
			await open("/admin/scrape");
			// The automatic scrape above it has a Refresh button too.
			await page
				.locator("section")
				.filter({ has: page.getByRole("heading", { name: "Import status" }) })
				.getByRole("button", { exact: true, name: "Refresh" })
				.click();
			const recent = page.getByText("Recent jobs", { exact: true });
			await recent.waitFor();
			await recent.scrollIntoViewIfNeeded();
			await page.getByText("reference", { exact: true }).first().waitFor();
			await shot("13-scrape-status");
		},
	},
];
