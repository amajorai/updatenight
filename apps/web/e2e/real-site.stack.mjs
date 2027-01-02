// The whole site as it runs for people: MongoDB in Docker, the real API and
// the built website, on this machine only. The stories, people and posts in it
// are made up (real-site.seed.mjs). It never talks to updatenight.com.

import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../.."
);
export const API = "http://localhost:3000";
export const WEB = "http://localhost:3001";
const MONGO_NAME = "un-real-site-mongo";
const DATABASE = "real_site";
const MONGO_PORT = 27_117;
/** Lines of the API that say something went wrong. */
const ERROR_LINE =
	/\b(error|exception|unhandled|rejection|E11000|failed|TypeError)\b/i;

/** With the switch OUTSIDE, other sites are the made-up ones of outside.mjs. */
const PRELOAD = path.join(REPO, "apps/web/e2e/outside.preload.mjs");

const running = new Set();
/** Everything the API and the website printed, for the report. */
export const output = { api: [], web: [] };

function run(command, args, options = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: "inherit", ...options });
		child.once("error", reject);
		child.once("exit", (code) =>
			code === 0
				? resolve()
				: reject(new Error(`${command} ${args[0]} stopped with ${code}`))
		);
	});
}

function keep(name, command, args, options) {
	const child = spawn(command, args, {
		stdio: ["ignore", "pipe", "pipe"],
		...options,
	});
	for (const stream of [child.stdout, child.stderr]) {
		stream.on("data", (chunk) => {
			output[name].push(
				...String(chunk)
					.split("\n")
					.filter((line) => line.trim())
			);
		});
	}
	running.add(child);
	child.once("exit", () => running.delete(child));
	return child;
}

async function waitFor(url, what, minutes = 2) {
	const end = Date.now() + minutes * 60_000;
	while (Date.now() < end) {
		const answer = await fetch(url).catch(() => null);
		if (answer?.ok) {
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	throw new Error(
		`${what} did not start\n${[...output.api, ...output.web].slice(-60).join("\n")}`
	);
}

/** Runs a script in the database's own shell and returns what it printed. */
export function mongo(script) {
	const result = spawnSync(
		"docker",
		["exec", MONGO_NAME, "mongosh", "--quiet", DATABASE, "--eval", script],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
	);
	if (result.status !== 0) {
		throw new Error(`mongosh: ${result.stderr || result.stdout}`);
	}
	return result.stdout.trim();
}

/** The same, for a script whose last value is `JSON.stringify(...)`. */
export const mongoJson = (script) => JSON.parse(mongo(script));

export async function startMongo() {
	spawnSync("docker", ["rm", "-f", MONGO_NAME]);
	// One plain server without a replica set, as production has.
	await run("docker", [
		"run",
		"-d",
		"--name",
		MONGO_NAME,
		"-p",
		`127.0.0.1:${MONGO_PORT}:27017`,
		"mongo:7",
	]);
	const end = Date.now() + 60_000;
	while (Date.now() < end) {
		const ping = spawnSync("docker", [
			"exec",
			MONGO_NAME,
			"mongosh",
			"--quiet",
			"--eval",
			"db.runCommand({ ping: 1 }).ok",
		]);
		if (ping.status === 0) {
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	throw new Error("MongoDB did not start");
}

let api;
let apiSwitches = {};
/**
 * Starts the API. `switches` turns optional features on or off; without them
 * it starts again with those it had.
 */
export async function startApi(switches = apiSwitches) {
	apiSwitches = switches;
	const preload = switches.OUTSIDE ? ["--preload", PRELOAD] : [];
	api = keep("api", "bun", [...preload, "apps/server/src/index.ts"], {
		cwd: REPO,
		env: {
			...process.env,
			BETTER_AUTH_SECRET: "only-for-the-test-site-on-this-machine",
			BETTER_AUTH_URL: API,
			CORS_ORIGIN: WEB,
			DATABASE_URL: `mongodb://127.0.0.1:${MONGO_PORT}/${DATABASE}`,
			PORT: "3000",
			SITE_URL: WEB,
			UPDATENIGHT_CATALOG_STORE_DIR: path.join(REPO, "catalog-store"),
			...switches,
		},
	});
	await waitFor(`${API}/health`, "The API");
}

/** Longer than the 10 seconds a release gives the server to stop. */
const STOP_MS = 12_000;

/** Stops the API as a release does, and fails when it does not end cleanly. */
export async function stopApi() {
	const child = api;
	if (child && child.exitCode === null) {
		const gone = new Promise((resolve) => child.once("exit", resolve));
		child.kill("SIGTERM");
		const kill = setTimeout(() => child.kill("SIGKILL"), STOP_MS);
		const code = await gone;
		clearTimeout(kill);
		if (code !== 0) {
			throw new Error(
				`The API did not stop cleanly (${code ?? "killed"})\n${output.api.slice(-30).join("\n")}`
			);
		}
	}
}

async function buildWeb(switches) {
	const web = path.join(REPO, "apps/web");
	const server = path.join(web, ".next/standalone/apps/web");
	if (!(process.env.REAL_SITE_REUSE_BUILD && existsSync(server))) {
		await run("bun", ["run", "build"], {
			cwd: web,
			env: {
				...process.env,
				// The browser reads only what the build knows.
				...Object.fromEntries(
					Object.entries(switches).filter(([name]) =>
						name.startsWith("NEXT_PUBLIC_")
					)
				),
				NEXT_PUBLIC_POST_PHOTOS: "1",
				NEXT_PUBLIC_SERVER_URL: API,
				NEXT_PUBLIC_SITE_URL: WEB,
				NODE_ENV: "production",
				SKIP_ENV_VALIDATION: "1",
			},
		});
	}
	cpSync(path.join(web, ".next/static"), path.join(server, ".next/static"), {
		recursive: true,
	});
	cpSync(path.join(web, "public"), path.join(server, "public"), {
		recursive: true,
	});
	return server;
}

/**
 * Builds and starts everything; the build and the data go at once. The API
 * can start again with other switches, the website keeps its own.
 */
export async function startStack({ seed, switches, webSwitches = switches }) {
	const data = (async () => {
		await startMongo();
		await startApi(switches);
		return await seed();
	})();
	const [server, seeded] = await Promise.all([buildWeb(webSwitches), data]);
	const before = switches.OUTSIDE ? ["--import", PRELOAD] : [];
	keep("web", "node", [...before, "server.js"], {
		cwd: server,
		env: {
			...process.env,
			HOSTNAME: "0.0.0.0",
			NEXT_PUBLIC_SERVER_URL: API,
			NODE_ENV: "production",
			PORT: "3001",
			...webSwitches,
		},
	});
	await waitFor(`${WEB}/version.json`, "The website");
	return seeded;
}

/** The lines of the API and the website that report an error, each once. */
export function errorLines() {
	const seen = new Map();
	for (const [name, lines] of Object.entries(output)) {
		for (const line of lines.filter((one) => ERROR_LINE.test(one))) {
			const key = `${name}: ${line.replace(/[\da-f]{8,}|\d+/gi, "#")}`;
			const found = seen.get(key);
			seen.set(key, { count: (found?.count ?? 0) + 1, line, name });
		}
	}
	return [...seen.values()].map(
		({ count, line, name }) => `${name} x${count}: ${line.slice(0, 400)}`
	);
}

export function stopStack() {
	for (const child of running) {
		child.kill("SIGKILL");
	}
	spawnSync("docker", ["rm", "-f", MONGO_NAME]);
}
