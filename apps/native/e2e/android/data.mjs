// The API of the Android walk and its made-up people, on this machine only:
// the same database and API as the site's own tests (apps/web/e2e).

import { spawnSync } from "node:child_process";
import { createServer } from "node:http";

import { picture } from "../../../web/e2e/outside.picture.mjs";
import {
	PASSWORD,
	seed,
	seedProblems,
} from "../../../web/e2e/real-site.seed.mjs";
import {
	API,
	mongo,
	mongoJson,
	startApi,
	startMongo,
	stopApi,
} from "../../../web/e2e/real-site.stack.mjs";
import { freshCode, secretOf } from "./totp.mjs";

const PHOTOS = "http://localhost:3002";
const SWITCHES = {
	R2_ACCESS_KEY_ID: "made-up",
	R2_ACCOUNT_ID: "made-up",
	R2_BUCKET: "made-up",
	R2_PUBLIC_URL: PHOTOS,
	R2_SECRET_ACCESS_KEY: "made-up",
};
/** Cloudflare's published test key: it takes the token of the test widget. */
const CAPTCHA = { TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" };
const SHAPES = [
	[1200, 800, [90, 140, 220]],
	[700, 1300, [210, 110, 90]],
	[1600, 500, [90, 170, 120]],
	[900, 900, [180, 140, 60]],
];
export const LONG_ALT =
	"A terminal where the third step of the agent is marked";

function servePhotos() {
	const files = new Map(
		SHAPES.map((shape, nr) => [`/photo-${nr}.png`, picture(...shape)]),
	);
	const server = createServer((request, response) => {
		const file = files.get(request.url);
		response.writeHead(file ? 200 : 404, { "Content-Type": "image/png" });
		response.end(file);
	});
	return new Promise((resolve) =>
		server.listen(3002, "127.0.0.1", () => resolve(server)),
	);
}

/** A post of Bo with four photos, one with one, one whose photo is gone. */
function addPhotos() {
	const photos = SHAPES.map(([width, height], nr) => ({
		alt: nr === 1 ? LONG_ALT : "",
		height,
		id: String(nr).padStart(24, "c"),
		url: `${PHOTOS}/photo-${nr}.png`,
		width,
	}));
	const lists = {
		four: photos,
		gone: [{ ...photos[0], url: `${PHOTOS}/gone.png` }],
		one: [photos[0]],
	};
	return mongoJson(`
		const bo = db.communityposts.findOne({ authorHandle: "bo-harbour" });
		const made = {};
		Object.entries(${JSON.stringify(lists)}).forEach(([name, attachments], at) => {
			const _id = new ObjectId();
			const when = new Date(Date.now() - at * 1000);
			db.communityposts.insertOne({
				allowReactions: true, attachments, authorHandle: bo.authorHandle,
				authorId: bo.authorId, authorName: bo.authorName,
				body: "Photos of the reader: " + name, createdAt: when,
				deletedAt: null, likedBy: [], ownerPublic: true, replyCount: 0,
				replyToId: null, rootId: null, status: "published", tags: [],
				target: null, type: "build-update", uniqueViewCount: 0,
				updatedAt: when, viewCount: 0, _id,
			});
			made[name] = String(_id);
		});
		JSON.stringify(made)`);
}

/** Gives a person an authenticator app and recovery codes. */
async function addTwoStep(person) {
	const made = await person.call("POST", "/auth/two-factor/enable", {
		password: PASSWORD,
	});
	const secret = secretOf(made.totpURI);
	await person.call("POST", "/auth/two-factor/verify-totp", {
		code: await freshCode(secret),
	});
	return { codes: made.backupCodes, secret };
}

const SERVER = "apps/server/src/index.ts";
/** A server that takes the call and never answers, as on a bad connection. */
export const freeze = (on) =>
	spawnSync("pkill", [on ? "-STOP" : "-CONT", "-f", SERVER]);

/** Ends every sign-in of a person, as "sign out everywhere" does. */
export const endSignIns = (person) =>
	mongo(
		`const user = db.user.findOne({ email: ${JSON.stringify(person.email)} });
		db.session.deleteMany({ userId: { $in: [user._id, String(user._id)] } }).deletedCount`,
	);

export async function startData() {
	await startMongo();
	await startApi(SWITCHES);
	const site = await seed();
	const posts = addPhotos();
	const twoStep = await addTwoStep(site.people.cy);
	const entries = await fetch(`${API}/api/entries?limit=1`);
	const [entry] = (await entries.json()).items;
	const photos = await servePhotos();
	// From here on a sign-in needs the security check, as on the live site.
	await stopApi();
	await startApi({ ...SWITCHES, ...CAPTCHA });
	return { ...site, entry, photos, posts, problems: seedProblems, twoStep };
}

export { PASSWORD };
