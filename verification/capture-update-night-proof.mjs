import { mkdir, writeFile } from "node:fs/promises";

const baseUrl = "http://127.0.0.1:3001";
const debuggerUrl = process.env.UPDATE_NIGHT_CDP_URL;
const loopbackHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

if (!debuggerUrl) {
	throw new Error(
		"Set UPDATE_NIGHT_CDP_URL to the local Chromium debugging URL."
	);
}

const debuggerAddress = new URL(debuggerUrl);
if (
	debuggerAddress.protocol !== "http:" ||
	!loopbackHosts.has(debuggerAddress.hostname) ||
	debuggerAddress.username ||
	debuggerAddress.password
) {
	throw new Error(
		"The Chromium debug URL must use an unauthenticated loopback address."
	);
}

const versionResponse = await fetch(new URL("/json/version", debuggerAddress), {
	signal: AbortSignal.timeout(5000),
});
if (!versionResponse.ok) {
	throw new Error(
		`Chromium debug endpoint returned ${versionResponse.status}.`
	);
}

const { webSocketDebuggerUrl } = await versionResponse.json();
const webSocketAddress = new URL(webSocketDebuggerUrl);
if (
	webSocketAddress.protocol !== "ws:" ||
	!loopbackHosts.has(webSocketAddress.hostname)
) {
	throw new Error("Chromium returned a non-loopback WebSocket address.");
}

const socket = new WebSocket(webSocketDebuggerUrl);
const pendingCommands = new Map();
const browserEvents = [];
let nextCommandId = 0;

await new Promise((resolve, reject) => {
	const timeout = setTimeout(
		() => reject(new Error("Chromium WebSocket did not open.")),
		5000
	);
	socket.addEventListener(
		"open",
		() => {
			clearTimeout(timeout);
			resolve();
		},
		{ once: true }
	);
	socket.addEventListener(
		"error",
		() => {
			clearTimeout(timeout);
			reject(new Error("Chromium WebSocket failed to open."));
		},
		{ once: true }
	);
});

socket.addEventListener("message", (event) => {
	const message = JSON.parse(String(event.data));
	if (typeof message.id === "number") {
		const pending = pendingCommands.get(message.id);
		if (!pending) {
			return;
		}
		pendingCommands.delete(message.id);
		if (message.error) {
			pending.reject(new Error(message.error.message));
			return;
		}
		pending.resolve(message.result ?? {});
		return;
	}
	browserEvents.push(message);
});

function command(method, params, sessionId) {
	return new Promise((resolve, reject) => {
		const id = ++nextCommandId;
		pendingCommands.set(id, { resolve, reject });
		socket.send(
			JSON.stringify({
				id,
				method,
				params,
				...(sessionId ? { sessionId } : {}),
			})
		);
	});
}

const delay = (milliseconds) =>
	new Promise((resolve) => setTimeout(resolve, milliseconds));
const outputDirectory = new URL("./", import.meta.url);
await mkdir(outputDirectory, { recursive: true });

async function captureScreenshot(filename) {
	await delay(1200);
	const screenshot = await command(
		"Page.captureScreenshot",
		{ captureBeyondViewport: false, format: "png", fromSurface: true },
		sessionId
	);
	const path = new URL(filename, outputDirectory);
	await writeFile(path, Buffer.from(screenshot.data, "base64"));
	return path.pathname;
}

async function readPage() {
	for (let attempt = 0; attempt < 50; attempt += 1) {
		try {
			const result = await command(
				"Runtime.evaluate",
				{
					expression:
						"({readyState:document.readyState,url:location.href,title:document.title,heading:document.querySelector('h1')?.innerText,body:document.body?.innerText.replace(/\\s+/g,' ').trim().slice(0,1200),nav:[...document.querySelectorAll('nav a')].map(link=>({label:link.innerText.trim(),href:link.getAttribute('href')})).filter(link=>link.label)})",
					returnByValue: true,
				},
				sessionId
			);
			const page = result.result?.value;
			if (page?.readyState === "complete" && page.title) {
				return page;
			}
		} catch {
			// Navigation temporarily clears the page execution context.
		}
		await delay(300);
	}
	throw new Error("The page did not finish rendering within 15 seconds.");
}

let sessionId;
let targetId;
try {
	({ targetId } = await command("Target.createTarget", { url: "about:blank" }));
	({ sessionId } = await command("Target.attachToTarget", {
		flatten: true,
		targetId,
	}));
	await Promise.all([
		command("Page.enable", {}, sessionId),
		command("Runtime.enable", {}, sessionId),
		command("Network.enable", {}, sessionId),
		command("Log.enable", {}, sessionId),
	]);
	await command(
		"Emulation.setDeviceMetricsOverride",
		{ deviceScaleFactor: 1, height: 1100, mobile: false, width: 1440 },
		sessionId
	);
	await command("Page.navigate", { url: `${baseUrl}/` }, sessionId);
	const explore = await readPage();
	const exploreScreenshot = await captureScreenshot(
		"update-night-discovery-proof.png"
	);

	await command(
		"Emulation.setDeviceMetricsOverride",
		{ deviceScaleFactor: 1, height: 844, mobile: true, width: 390 },
		sessionId
	);
	const mobileScreenshot = await captureScreenshot(
		"update-night-discovery-mobile.png"
	);

	await command(
		"Emulation.setDeviceMetricsOverride",
		{ deviceScaleFactor: 1, height: 1100, mobile: false, width: 1440 },
		sessionId
	);
	const routeChecks = [];
	let challengesScreenshot;
	for (const route of [
		"/projects?q=flow+planner&type=",
		"/talent?skill=AI&openToWork=true",
		"/events?window=upcoming&type=hackathon",
	]) {
		const url = new URL(route, baseUrl).toString();
		await command("Page.navigate", { url }, sessionId);
		const page = await readPage();
		const response = [...browserEvents]
			.reverse()
			.find(
				(event) =>
					event.sessionId === sessionId &&
					event.method === "Network.responseReceived" &&
					event.params.type === "Document" &&
					event.params.response.url.startsWith(url)
			);
		routeChecks.push({
			path: route,
			status: response?.params.response.status ?? null,
			title: page.title,
			heading: page.heading,
			url: page.url,
		});
		if (route.startsWith("/events")) {
			challengesScreenshot = await captureScreenshot(
				"update-night-challenges-proof.png"
			);
		}
	}

	const errors = browserEvents
		.filter(
			(event) =>
				event.sessionId === sessionId &&
				(event.method === "Runtime.exceptionThrown" ||
					(event.method === "Log.entryAdded" &&
						event.params.entry.level === "error"))
		)
		.map((event) => ({
			method: event.method,
			message: event.params.exceptionDetails?.text ?? event.params.entry?.text,
		}));

	console.log(
		JSON.stringify(
			{
				explore: {
					title: explore.title,
					heading: explore.heading,
					navigation: explore.nav,
					bodyPreview: explore.body,
				},
				routeChecks,
				screenshots: [
					exploreScreenshot,
					mobileScreenshot,
					challengesScreenshot,
				],
				browserErrors: errors,
			},
			null,
			2
		)
	);
} finally {
	if (socket.readyState === WebSocket.OPEN) {
		if (targetId) {
			await command("Target.closeTarget", { targetId });
		}
		socket.close();
	}
}
