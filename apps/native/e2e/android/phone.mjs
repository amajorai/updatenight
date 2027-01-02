// The phone of the Android walk, driven with adb: what is on the screen, taps,
// typing, its connection and pictures. Nothing is added to the app for it: it
// reads what a screen reader gets.

import { execFileSync, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const APP = "com.updatenight.app";
const OUT = process.env.SHOTS_DIR;
/** Longer than the 400 ms of the app's hold. */
const HOLD_MS = 900;
const WAIT_S = 30;
const KEY = { back: "4", delete: "67", end: "123", enter: "66" };
const NODE = /<node ([^>]*?)\/?>/g;
const FIELD = /([\w-]+)="([^"]*)"/g;
const MANY = 32 * 1024 * 1024;

export const sleep = (seconds) =>
	new Promise((resolve) => setTimeout(resolve, seconds * 1000));

const adb = (...args) =>
	execFileSync("adb", args, { maxBuffer: MANY, timeout: 90_000 });
export const shell = (...args) => adb("shell", ...args).toString();

const NAMED = { amp: "&", apos: "'", gt: ">", lt: "<", quot: '"' };
const plain = (text) =>
	text.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (whole, name) => {
		if (!name.startsWith("#")) {
			return NAMED[name] ?? whole;
		}
		const hex = name[1].toLowerCase() === "x";
		return String.fromCodePoint(
			Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10),
		);
	});

/** Everything on the screen, or null while the screen still moves. */
function look() {
	const { stdout } = spawnSync(
		"adb",
		["exec-out", "uiautomator", "dump", "/dev/tty"],
		{ encoding: "utf8", maxBuffer: MANY, timeout: 60_000 },
	);
	if (!stdout?.includes("<hierarchy")) {
		return null;
	}
	return [...stdout.matchAll(NODE)].map(([, fields]) => {
		const node = Object.fromEntries(
			[...fields.matchAll(FIELD)].map(([, name, value]) => [
				name,
				plain(value),
			]),
		);
		const [left, top, right, bottom] = node.bounds.match(/-?\d+/g).map(Number);
		return {
			bottom,
			clickable: node.clickable === "true",
			enabled: node.enabled === "true",
			field: node.class === "android.widget.EditText",
			label: node["content-desc"],
			left,
			right,
			selected: node.selected === "true",
			text: node.text,
			top,
		};
	});
}

const fits = (words, value) =>
	typeof words === "string" ? value === words : words.test(value);
const visible = ({ bottom, left, right, top }) => bottom > top && right > left;

/** What on the screen has these words, buttons first. */
function matches(screen, words) {
	return screen
		.filter((node) => visible(node))
		.filter(({ label, text }) => fits(words, text) || fits(words, label))
		.sort((a, b) => Number(b.clickable) - Number(a.clickable));
}

const wordsOn = (screen) =>
	[
		...new Set(
			(screen ?? [])
				.flatMap(({ label, text }) => [text, label])
				.filter(Boolean),
		),
	]
		.join(" | ")
		.slice(0, 1500);

async function until(check, what, seconds = WAIT_S) {
	const end = Date.now() + seconds * 1000;
	let screen = null;
	do {
		const now = look();
		screen = now ?? screen;
		const found = now && check(now);
		if (found) {
			return found;
		}
		await sleep(0.5);
	} while (Date.now() < end);
	throw new Error(
		`${what} after ${seconds} s. On the screen: ${wordsOn(screen)}`,
	);
}

/** Waits until the words are on the screen. */
export const see = (words, seconds) =>
	until((screen) => matches(screen, words)[0], `no ${words}`, seconds);
/** Waits until they are not. */
export const seeNo = (words, seconds) =>
	until(
		(screen) => matches(screen, words).length === 0,
		`still ${words}`,
		seconds,
	);

const middle = ({ bottom, left, right, top }) => [
	String(Math.round((left + right) / 2)),
	String(Math.round((top + bottom) / 2)),
];

/** `nr` is which one, counted from 0, when several have these words. */
export async function tap(words, { nr = 0 } = {}) {
	const target = await until(
		(screen) => matches(screen, words)[nr],
		`no ${words} (${nr + 1})`,
	);
	shell("input", "tap", ...middle(target));
}

/** A finger that stays. */
export async function hold(words) {
	const at = middle(await see(words));
	shell("input", "swipe", ...at, ...at, String(HOLD_MS));
}

const swipe = (...points) => shell("input", "swipe", ...points.map(String));
/** Pulls the page down from its top, as to load it again. */
export const pull = () => swipe(540, 900, 540, 2000, 400);
export const swipeUp = () => swipe(540, 1900, 540, 500, 300);
export const swipeLeft = () => swipe(950, 1200, 130, 1200, 250);
export const press = (key) => shell("input", "keyevent", KEY[key]);

const fieldAt = (nr) =>
	until(
		(screen) => screen.filter(({ field }) => field)[nr],
		`no text field ${nr + 1}`,
	);

/** Types into a text field, counted from the top, and checks what arrived. */
export async function type(nr, text) {
	shell("input", "tap", ...middle(await fieldAt(nr)));
	await sleep(1.5);
	for (let attempt = 0; attempt < 3; attempt += 1) {
		press("end");
		const before = await fieldAt(nr);
		const erase = Array.from({ length: before.text.length + 1 });
		shell("input", "keyevent", ...erase.map(() => KEY.delete));
		shell("input", "text", `'${text}'`);
		await sleep(1);
		// A password comes back as dots: only its length can be checked.
		if ((await fieldAt(nr)).text.length === text.length) {
			return;
		}
	}
	throw new Error(`the text field ${nr + 1} did not take the text`);
}

/** Types a code whose last digit sends it, so the field is gone after. */
export async function typeCode(code) {
	shell("input", "tap", ...middle(await fieldAt(0)));
	await sleep(1);
	shell("input", "text", code);
}

/** Opens a page by its link; `cold` starts the app anew. */
export async function open(route, { cold = false } = {}) {
	if (cold) {
		shell("am", "force-stop", APP);
	}
	shell(
		"am",
		"start",
		"-W",
		"-a",
		"android.intent.action.VIEW",
		"-d",
		`updatenight://${route}`,
		APP,
	);
	await sleep(cold ? 6 : 2);
}

/** As on a phone that just got the app. */
export const forget = () => shell("pm", "clear", APP);
export const dark = (on) =>
	shell("cmd", "uimode", "night", on ? "yes" : "no");
export const largeText = (on) =>
	shell("settings", "put", "system", "font_scale", on ? "1.3" : "1.0");

/** The API and the pictures of this machine, under the app's own addresses. */
const PORTS = ["tcp:3000", "tcp:3002"];
export function connect(on) {
	for (const port of PORTS) {
		if (on) {
			adb("reverse", port, port);
		} else {
			spawnSync("adb", ["reverse", "--remove", port]);
		}
	}
}
/** Cuts the internet; the cable to this machine stays. */
export const internet = (on) =>
	shell("cmd", "connectivity", "airplane-mode", on ? "disable" : "enable");

export function shot(name) {
	writeFileSync(
		path.join(OUT, `${name}.png`),
		adb("exec-out", "screencap", "-p"),
	);
}

export const isRunning = () =>
	spawnSync("adb", ["shell", "pidof", APP]).stdout.toString().trim() !== "";
export const clearLog = () => spawnSync("adb", ["logcat", "-c"]);
/** What the app wrote as warnings and errors. */
export const log = () =>
	spawnSync(
		"adb",
		"logcat -d -v brief AndroidRuntime:E ReactNativeJS:W ReactNative:E libc:F *:S".split(
			" ",
		),
		{ encoding: "utf8", maxBuffer: MANY },
	).stdout.slice(-20_000);

/** No password manager and no first-use notes of the keyboard over the app. */
export function calm() {
	shell("settings", "put", "secure", "autofill_service", "null");
	shell("settings", "put", "secure", "stylus_handwriting_enabled", "0");
}
