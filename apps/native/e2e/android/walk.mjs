// Plays every scene on the emulator that ../../android-build/walk.sh started.
// ANDROID_SCENES names only some of them, by a part of their name.

import { writeFileSync } from "node:fs";
import path from "node:path";

import { errorLines, stopStack } from "../../../web/e2e/real-site.stack.mjs";
import { startData } from "./data.mjs";
import { calm, clearLog, connect, isRunning, log, shot } from "./phone.mjs";
import { scenes } from "./scenes.mjs";

const wanted = (process.env.ANDROID_SCENES ?? "")
	.split(",")
	.map((name) => name.trim())
	.filter(Boolean);
const chosen = Object.entries(scenes).filter(
	([name]) =>
		wanted.length === 0 || wanted.some((part) => name.includes(part)),
);

async function play(name, scene, site) {
	clearLog();
	const start = Date.now();
	let fault = null;
	try {
		await scene(site);
		if (!isRunning()) {
			fault = "the app stopped";
		}
	} catch (error) {
		fault = error.message;
		try {
			shot(`FAILED-${name.replace(/\W+/g, "-")}`);
		} catch {
			// The phone itself is gone: the words have to do.
		}
	}
	const took = Math.round((Date.now() - start) / 1000);
	console.log(`${fault ? "FAILED" : "ok"} ${name} (${took} s)`);
	const said = log().trim();
	if (fault) {
		console.log(`  ${fault}\n${said.slice(-3000)}`);
	}
	return { fault, name, said, took };
}

let failed = true;
try {
	if (chosen.length === 0) {
		throw new Error(`no scene is called ${wanted}`);
	}
	const site = await startData();
	console.log(`STACK_OK ${site.problems.join("\n")}`);
	calm();
	connect(true);
	const played = [];
	for (const [name, scene] of chosen) {
		played.push(await play(name, scene, site));
	}
	const words = played.map(
		({ fault, name, said, took }) =>
			`${fault ? "FAILED" : "ok"} ${name} (${took} s)\n${fault ?? ""}\n${said}\n`,
	);
	const api = errorLines().join("\n");
	writeFileSync(
		path.join(process.env.SHOTS_DIR, "report.txt"),
		`${words.join("\n")}\nAPI\n${api}\n`,
	);
	console.log(`API\n${api}`);
	failed = played.some(({ fault }) => fault);
} finally {
	stopStack();
}
console.log(failed ? "WALK_FAILED" : "WALK_OK");
process.exit(failed ? 1 : 0);
