// What the scenes of the daily domain rating do behind the page: start its own
// servers (feature-domain-rating.server.mjs), run the real daily job, let a day
// pass and read what is stored and sent.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { DOMAIN, says, source } from "./feature-domain-rating.outside.mjs";
import { MAIL_HOST, outbox } from "./feature-newsletter.outside.mjs";
import {
	API,
	mongo,
	mongoJson,
	output,
	REPO,
	WEB,
} from "./real-site.stack.mjs";

export const PAGE = "/admin/domain-rating";
export const SITE_HOST = `app.${DOMAIN}`;
export const KEY = "made-up-rating-key";
export const HIGH_SUBJECT = "[Update Night] Domain rating at a new high: ";
const OWN_API = "http://127.0.0.1:3041";
const OWN_WEB = "http://localhost:3043";
const CRON_SECRET = "made-up-cron-secret";
const DAY_MS = 86_400_000;
const SINGAPORE_MS = 8 * 3_600_000;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function keep(command, args, options) {
	const child = spawn(command, args, {
		stdio: ["ignore", "pipe", "pipe"],
		...options,
	});
	for (const stream of [child.stdout, child.stderr]) {
		stream.on("data", (chunk) => {
			output["domain-rating"].push(
				...String(chunk)
					.split("\n")
					.filter((line) => line.trim())
			);
		});
		// The test ends without waiting for these two servers, and ends them.
		stream.unref();
	}
	child.unref();
	process.once("exit", () => child.kill("SIGKILL"));
}

async function started(address) {
	for (let tries = 0; tries < 120; tries += 1) {
		const answer = await fetch(address, {
			headers: { Connection: "close" },
		}).catch(() => null);
		if (answer?.ok) {
			return;
		}
		await pause(500);
	}
	throw new Error(
		`${address} did not start\n${output["domain-rating"].slice(-40).join("\n")}`
	);
}

/** The feature's own API and website, on the database of the site. */
export async function startServers() {
	output["domain-rating"] = [];
	const outside = path.join(REPO, "apps/web/e2e/outside.preload.mjs");
	const servers = path.join(
		REPO,
		"apps/web/e2e/feature-domain-rating.server.mjs"
	);
	keep("bun", ["--preload", outside, servers], {
		cwd: REPO,
		env: {
			...process.env,
			// The same as the API of the site, so its sessions count here.
			BETTER_AUTH_SECRET: "only-for-the-test-site-on-this-machine",
			BETTER_AUTH_URL: API,
			CORS_ORIGIN: WEB,
			CRON_SECRET,
			DATABASE_URL: "mongodb://127.0.0.1:27117/real_site",
			DOMAIN_RATING_EMAIL_ENABLED: "true",
			OPEN_PAGE_RANK_API_KEY: KEY,
			OWN_API,
			SITE_URL: `https://${SITE_HOST}`,
			USESEND_API_KEY: "made-up",
			USESEND_URL: `https://${MAIL_HOST}`,
		},
	});
	keep("node", ["--import", outside, "--import", servers, "server.js"], {
		cwd: path.join(REPO, "apps/web/.next/standalone/apps/web"),
		env: {
			...process.env,
			HOSTNAME: "0.0.0.0",
			NEXT_PUBLIC_SERVER_URL: API,
			NODE_ENV: "production",
			OWN_API,
			PORT: new URL(OWN_WEB).port,
		},
	});
	await started(`${OWN_API}/api/health`);
	await started(`${OWN_WEB}/version.json`);
}

export const own = (route, options = {}) =>
	fetch(`${OWN_API}${route}`, {
		...options,
		// mongo() stops this process: a connection kept open can be gone then.
		headers: { Connection: "close", ...options.headers },
	});

/** Sets switches of the own API; an empty value turns one off. */
export async function switchTo(values) {
	const answer = await own("/switches", {
		body: JSON.stringify(values),
		method: "POST",
	});
	assert.equal(answer.status, 200);
}

/** One run of the real daily job, and what it says it did. */
export async function job(again = false) {
	const answer = await own(
		`/api/cron/domain-rating${again ? "?again=1" : ""}`,
		{ headers: { "x-cron-secret": CRON_SECRET }, method: "POST" }
	);
	assert.equal(answer.status, 200);
	const { enabled, mailed, outcome } = await answer.json();
	if (!enabled) {
		return "off";
	}
	return mailed ? `${outcome}, mailed` : outcome;
}

/** Everything that is stored becomes a day older: a new day begins. */
const nextDay = () =>
	mongo(`for (const name of ["domainratings", "domainratingchecks"]) {
		db[name].find({ domain: "${DOMAIN}" }).sort({ day: 1 }).toArray().forEach((row) => {
			const day = new Date(Date.parse(row.day) - ${DAY_MS}).toISOString().slice(0, 10);
			db[name].updateOne({ _id: row._id }, { $set: { day } });
		});
	}`);

/** A new day on which the source gives this score, or this other answer. */
export function newDay(answer) {
	nextDay();
	source.answer = typeof answer === "number" ? says.score(answer) : answer;
	return job();
}

/** The stored scores, the oldest day first. */
export const scores = () =>
	mongoJson(
		`JSON.stringify(db.domainratings.find({ domain: "${DOMAIN}" }).sort({ day: 1 }).toArray().map((row) => row.score))`
	);

/** The mails about a new high after `from`; all features share the outbox. */
export const highMails = (from) =>
	outbox.slice(from).filter((mail) => mail.subject.startsWith(HIGH_SUBJECT));

const SAY = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
	year: "numeric",
});
/** A day as the page writes it, counted back from today in Singapore. */
export const dayBack = (days) =>
	SAY.format(new Date(Date.now() + SINGAPORE_MS - days * DAY_MS));

/** The page as a server with the feature gives it, at the site's address. */
async function throughOwnWeb(page) {
	await page.route(
		(url) => url.origin === WEB && url.pathname === PAGE,
		async (route) => {
			const request = route.request();
			if (request.method() !== "GET") {
				return route.fallback();
			}
			try {
				const response = await route.fetch({
					headers: { ...request.headers(), "accept-encoding": "identity" },
					maxRedirects: 0,
					url: request.url().replace(WEB, OWN_WEB),
				});
				await route.fulfill({ response });
			} catch {
				// The page left before the answer came.
				await route.abort().catch(() => null);
			}
		}
	);
}

/** Nothing stored, the feature on, nothing asked, and the page set up. */
export async function begin(page) {
	mongo(
		`for (const name of ["domainratings", "domainratingchecks"]) db[name].deleteMany({ domain: "${DOMAIN}" });`
	);
	source.asked.length = 0;
	source.answer = says.down;
	await switchTo({
		DOMAIN_RATING_EMAIL_ENABLED: "true",
		MAIL_REFUSED: "",
		OPEN_PAGE_RANK_API_KEY: KEY,
	});
	await throughOwnWeb(page);
	return outbox.length;
}
