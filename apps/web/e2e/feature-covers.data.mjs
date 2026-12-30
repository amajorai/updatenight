// The made-up entries of the picture jobs (#171), the calls that start the
// jobs, and what the database holds before and after. The jobs take the entry
// looked at longest ago first and then the lowest id, so these ids are lower
// than any other: a run with a limit takes only entries of this file.

import { SHOTS } from "./feature-extra.outside.mjs";
import { PHOTOS } from "./feature-photos.outside.mjs";
import { API, mongo, mongoJson } from "./real-site.stack.mjs";

/** The same made-up value as in feature-reference-import: one API runs both. */
export const CRON_SECRET = "made-up-for-the-test";
export const OLDER = `https://${SHOTS}/older-picture.png`;
export const CHOSEN = `https://${SHOTS}/chosen-by-hand.png`;
export const OWNER = "gil-harbour";

const id = (nr) => `c0e${String(nr).padStart(2, "0")}`.padStart(24, "0");
const card = (repo) => `https://opengraph.githubassets.com/1/${OWNER}/${repo}`;

const tool = (nr, name, more) => {
	const word = name.toLowerCase();
	const repo = `cover-${word}`;
	return {
		_id: id(nr),
		body: { overview: "It reads the logs." },
		categories: ["Developer Tools"],
		github: { stars: 100 * nr },
		homepageUrl: `https://${repo}.example`,
		kind: "tool",
		name: `Coverlight ${name}`,
		ogImage: card(repo),
		repoUrl: `https://github.com/${OWNER}/${repo}`,
		slug: `coverlight-${word}`,
		...more,
	};
};

/** In the order the job takes them. */
export const TOOLS = [
	tool(1, "Lamp"),
	tool(2, "Dune", { coverSource: "github-card" }),
	tool(3, "Harbour", {
		coverSource: "github-card",
		ogImage: `${PHOTOS}/covers/tool/coverlight-harbour-card.png`,
		screenshots: [`${PHOTOS}/covers/tool/coverlight-harbour-card.png`],
	}),
	tool(4, "Tide", { screenshots: [card("cover-tide"), OLDER] }),
	tool(5, "Reef"),
];

const library = (nr, name, site) => ({
	_id: id(nr),
	categories: ["UI Components"],
	homepageUrl: `https://${site}.example`,
	kind: "component-library",
	name: `Covelight ${name}`,
	slug: `covelight-${name.toLowerCase()}`,
});

/** One to fill, one with nothing to find, and one with components already. */
export const [FILLED, EMPTY, KIT] = [
	library(11, "Parts", "cove-ui"),
	library(12, "Bare", "empty-ui"),
	library(20, "Kit", "demo-ui"),
];

const component = (nr, name, more) => {
	const slug = name.toLowerCase().replace(" ", "-");
	const docsUrl = `https://demo-ui.example/docs/components/${slug}`;
	return {
		_id: id(nr),
		categories: ["components"],
		componentLibrarySlug: KIT.slug,
		componentSlug: slug,
		docsUrl,
		homepageUrl: docsUrl,
		kind: "component",
		name,
		parentLibraryId: KIT._id,
		slug: `${KIT._id}-${slug}`,
		...more,
	};
};

/** No picture, the share card of its library as one, and a page with no demo. */
export const COMPONENTS = [
	component(21, "Wave Button"),
	component(22, "Tide Table", {
		componentPreview: {
			type: "image",
			url: "https://demo-ui.example/api/og?title=Tide",
		},
	}),
	component(23, "Plain Note"),
];

const ROWS = [...TOOLS, FILLED, EMPTY, KIT, ...COMPONENTS];
const idsOf = (rows) =>
	`${JSON.stringify(rows.map((row) => row._id))}.map((id) => ObjectId(id))`;

/** Everything of this file as it was, also after a view that stopped. */
export function reset() {
	mongo(`
		const ids = ${idsOf(ROWS)};
		const old = db.entries.find(
			{ $or: [{ _id: { $in: ids } }, { parentLibraryId: { $in: ids } }] },
			{ _id: 1 }
		).toArray().map((row) => row._id);
		db.entrypicturechanges.deleteMany({ entryId: { $in: old } });
		db.entries.deleteMany({ _id: { $in: old } });
		const at = new Date(Date.now() - 40 * 86400000);
		db.entries.insertMany(${JSON.stringify(ROWS)}.map((row) => ({
			tagline: "Reads long logs and says what went wrong",
			description: "A made-up entry of the test site.",
			tags: ["covers"], pricing: "free", status: "published",
			source: { kind: "manual" }, viewCount: 0,
			publishedAt: at, sharedAt: at, createdAt: at, updatedAt: at, ...row,
			_id: ObjectId(row._id),
			...(row.parentLibraryId ? { parentLibraryId: ObjectId(row.parentLibraryId) } : {}),
		})));
	`);
}

/** The pictures of these entries. A field an entry lacks is not in the answer. */
export const picturesOf = (rows) =>
	mongoJson(`JSON.stringify(
		db.entries.find({ _id: { $in: ${idsOf(rows)} } }).sort({ _id: 1 }).toArray()
			.map(({ componentPreview, coverSource, ogImage, screenshots, slug }) =>
				({ componentPreview, coverSource, ogImage, screenshots, slug }))
	)`);

/** How many changes of these entries the jobs wrote down. */
export const changesOf = (rows) =>
	mongoJson(
		`JSON.stringify(db.entrypicturechanges.countDocuments({ entryId: { $in: ${idsOf(rows)} } }))`
	);

export const componentsOf = (row) =>
	mongoJson(`JSON.stringify(
		db.entries.find({ parentLibraryId: ObjectId("${row._id}") }).sort({ componentSlug: 1 }).toArray()
			.map(({ componentSlug, name, status }) => ({ componentSlug, name, status }))
	)`);

/** Somebody at the desk gives an entry a picture by hand. */
export const chooseByHand = (row) =>
	mongo(`db.entries.updateOne(
		{ _id: ObjectId("${row._id}") },
		{ $set: { ogImage: "${CHOSEN}", screenshots: ["${CHOSEN}"] } }
	)`);

/** Starts a job the way an operator does, and gives its answer. */
export async function job(address, secret = CRON_SECRET) {
	const answer = await fetch(`${API}/api/cron/${address}`, {
		headers: { Connection: "close", "x-cron-secret": secret },
		method: "POST",
	});
	const body = await answer.json();
	console.log(`covers: ${address} ${answer.status} ${JSON.stringify(body)}`);
	return { ...body, answered: answer.status };
}
