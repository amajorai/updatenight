// Made-up people and what they made, through the real API: every write here is
// also a check that the write works. Only what has no public route (a verified
// address, a news story, a team's checked domain) goes straight to the database.

import { randomUUID } from "node:crypto";
import { addCatalog } from "./real-site.catalog.mjs";
import { API, mongo, mongoJson, WEB } from "./real-site.stack.mjs";

export const PASSWORD = "Correct-Horse-1230";
const DAY_MS = 86_400_000;
/** What did not go as expected, for the report. */
export const seedProblems = [];

const JOB_TEXT =
	"You build the tools other people build with: the API, the website and the small command line app. We are five people, we ship every day and we answer our own support mail.";
const ARTICLE_TEXT = `Most agents fail on the boring part.

## Start with the logs

Read what the agent did before you change the prompt. A **short** list helps:

- which tool it called
- what came back
- what it did next

\`\`\`ts
const answer = await agent.run("Sum up the logs");
console.log(answer);
\`\`\`

> The fix is nearly always one line.

Read more in [our docs](https://example.com/docs).
`;

/** A person with a session. */
class Person {
	constructor(name, handle) {
		this.name = name;
		this.handle = handle;
		this.email = `${handle}@example.com`;
		this.cookies = new Map();
	}

	async call(method, route, body, expected = [200, 201, 204]) {
		const answer = await fetch(`${API}/api${route}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: {
				...(body === undefined ? {} : { "Content-Type": "application/json" }),
				// mongo() stops this process for seconds: a connection kept open can
				// be gone by then, and the next call would fail on it.
				Connection: "close",
				Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
				Origin: WEB,
			},
			method,
		});
		for (const cookie of answer.headers.getSetCookie()) {
			const [pair] = cookie.split(";");
			const at = pair.indexOf("=");
			this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
		}
		const text = await answer.text();
		if (!expected.includes(answer.status)) {
			seedProblems.push(
				`${this.handle} ${method} ${route}: ${answer.status} ${text.slice(0, 300)}`
			);
			return null;
		}
		try {
			return JSON.parse(text);
		} catch {
			return null;
		}
	}

	async join(role) {
		await this.call("POST", "/auth/sign-up/email", {
			email: this.email,
			name: this.name,
			password: PASSWORD,
		});
		mongo(
			`db.user.updateOne({ email: ${JSON.stringify(this.email)} }, { $set: { emailVerified: true${role ? `, role: ${JSON.stringify(role)}` : ""} } })`
		);
		await this.signIn();
	}

	/** A new session, for the first time or after a case that signed out. */
	async signIn() {
		this.cookies.clear();
		await this.call("POST", "/auth/sign-in/email", {
			email: this.email,
			password: PASSWORD,
		});
	}

	profile(more = {}) {
		return this.call("PUT", "/community/profile/self", {
			accountType: "builder",
			bio: `${this.name} builds small tools and writes about them.`,
			displayName: this.name,
			handle: this.handle,
			headline: "Builds small tools",
			skills: ["typescript", "agents"],
			...more,
		});
	}
}

const dayOf = (offset) =>
	new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

function addNews() {
	return mongoJson(`
		const now = Date.now();
		const rows = Array.from({ length: 12 }, (_, at) => ({
			title: "Made-up story " + (at + 1) + ": a small model learns to read long logs",
			summary: "A made-up story for the test site. It says what changed, who it is for and what to try first.",
			sourceUrl: "https://example.com/story-" + at,
			sourceKey: "https://example.com/story-" + at,
			sourceName: "Example News",
			postedAt: new Date(now - at * 7200000),
			ingestedAt: new Date(now - at * 7200000),
			status: "published",
			topics: ["agents"],
			category: ["launch", "research", "update"][at % 3],
			createdAt: new Date(now), updatedAt: new Date(now),
		}));
		JSON.stringify(Object.values(db.news.insertMany(rows).insertedIds).map(String));
	`);
}

async function addTeam(ada) {
	const org = await ada.call("POST", "/auth/organization/create", {
		name: "Lantern Works",
		slug: "lantern-works",
	});
	const orgId = org?.id ?? org?.data?.id;
	if (!orgId) {
		return {};
	}
	const owner = mongoJson(
		`JSON.stringify(String(db.user.findOne({ email: ${JSON.stringify(ada.email)} })._id))`
	);
	mongo(
		`db.domainverifications.insertOne({ orgId: ${JSON.stringify(orgId)}, domain: "example.com", token: "made-up", status: "verified", createdBy: ${JSON.stringify(owner)}, verifiedAt: new Date(), createdAt: new Date(), updatedAt: new Date() })`
	);
	const jobs = [];
	for (const [title, role, remote] of [
		["Engineer for the API", "engineering", "remote"],
		["Designer for the website", "design", "hybrid"],
	]) {
		const job = await ada.call("POST", `/organizations/${orgId}/jobs`, {
			applyUrl: "https://example.com/apply",
			description: JOB_TEXT,
			location: "Osaka",
			remote,
			role,
			salary: "$90k to $120k",
			stack: ["typescript"],
			title,
			type: "full-time",
		});
		jobs.push(job?.job?.slug ?? job?.slug);
	}
	return { job: jobs[0], orgId };
}

async function addMessages(ada, bo, cy) {
	const start = (from, to, body) =>
		from.call("POST", "/messages/conversations", {
			body,
			clientId: randomUUID(),
			handle: to.handle,
		});
	const talk = await start(bo, ada, "Hi Ada, how do you read the logs?");
	const id = talk?.conversation?.id ?? talk?.id ?? talk?.conversationId;
	if (!id) {
		seedProblems.push(`no conversation id: ${JSON.stringify(talk)}`);
		return;
	}
	await ada.call(
		"POST",
		`/messages/conversations/${id}/accept`,
		undefined,
		[200, 201, 204, 409]
	);
	for (let at = 0; at < 14; at += 1) {
		const from = at % 2 ? bo : ada;
		await from.call("POST", `/messages/conversations/${id}/messages`, {
			body:
				at === 5
					? "https://example.com/a-very-long-address/that-does-not-wrap/because-it-has-no-spaces-in-it-at-all/index.html"
					: `Line ${at + 1} of a made-up talk about logs and tools.`,
			clientId: randomUUID(),
		});
	}
	await start(cy, ada, "Hello, this is a request from someone new.");
	return id;
}

/** Fills the site and returns the people and an address for every kind of page. */
export async function seed() {
	const ada = new Person("Ada Lantern", "ada");
	const bo = new Person("Bo Harbour", "bo-harbour");
	const cy = new Person("Cy Newcomer", "cy-new");
	const root = new Person("Root Keeper", "root-keeper");
	const blank = new Person("Blank Slate", "blank");
	await Promise.all([
		ada.join(),
		bo.join(),
		cy.join(),
		blank.join(),
		root.join("admin"),
	]);
	await Promise.all([
		ada.profile({ mapPlace: "jp-osaka", onMap: true, openToWork: true }),
		bo.profile({ mapPlace: "jp", onMap: true }),
		cy.profile({ mapPlace: "au-sydney" }),
	]);
	const news = addNews();
	const posts = [];
	const say = async (person, body, more = {}) => {
		const made = await person.call("POST", "/community/feed", {
			body,
			tags: ["agents"],
			type: "discussion",
			...more,
		});
		const id = made?.id ?? made?.post?.id;
		if (id) {
			posts.push(id);
		}
		return id;
	};
	const first = await say(ada, "Shipped a log reader today. #agents");
	for (let at = 0; at < 6; at += 1) {
		await say(
			at % 2 ? ada : bo,
			`Post ${at}. ${"Words that wrap when the column narrows. ".repeat(5)}`,
			{ type: at % 3 ? "discussion" : "build-update" }
		);
	}
	if (first) {
		const reply = await say(bo, "Which model reads them?", {
			replyToId: first,
		});
		await say(ada, "A small one.", { replyToId: reply ?? first });
	}
	await say(cy, "A reply to a story.", {
		target: { itemId: news[0], itemType: "news" },
	});
	const projects = [];
	for (const [person, title] of [
		[ada, "Log Lantern"],
		[bo, "Harbour Map"],
		[ada, "Night Reader"],
	]) {
		const made = await person.call("POST", "/community/projects", {
			category: "Developer tools",
			description: `${title} reads long logs and says what went wrong.`,
			tagline: "Says what went wrong in long logs",
			tags: ["agents"],
			title,
			type: "tool",
		});
		projects.push(made?.project?.id ?? made?.id);
	}
	await ada.call("POST", "/launches", {
		day: dayOf(0),
		projectId: projects[0],
	});
	await bo.call("POST", "/launches", { day: dayOf(1), projectId: projects[1] });
	const article = randomUUID().replaceAll("-", "").slice(0, 24);
	const draft = randomUUID().replaceAll("-", "").slice(0, 24);
	await ada.call("POST", `/community/articles/${article}/publish`, {
		markdown: ARTICLE_TEXT,
		title: "Why most agents fail on the boring part",
	});
	await ada.call("PUT", `/community/articles/${draft}/draft`, {
		markdown: "Half a thought.",
		title: "An unfinished article",
	});
	await bo.call("PUT", "/follows/person/ada");
	await ada.call("PUT", "/follows/person/bo-harbour");
	const { job, orgId } = await addTeam(ada);
	const conversation = await addMessages(ada, bo, cy);
	const catalog = await addCatalog({ ada, news: news[0], orgId, root });
	return {
		article,
		catalog,
		conversation,
		draft,
		job,
		news: news[0],
		orgId,
		people: { ada, blank, bo, cy, root },
		post: first,
		posts,
		project: projects[0],
	};
}
