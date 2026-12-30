// Browser fixture for the admin workflow tests: mock API server, Next dev server, browser pages and the flow queue.

import { spawn, spawnSync } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { it } from "node:test";
import { chromium, webkit } from "playwright";
import { nextBin, webRoot } from "./admin-workflows.constants.mjs";
import { handleAdminMockApi } from "./admin-workflows.mock-admin-people.mjs";
import { sendJson } from "./admin-workflows.mock-core.mjs";
import { resetMockState } from "./admin-workflows.mock-events.mjs";
import { handlePublicMockApi } from "./admin-workflows.mock-public.mjs";
import { handleStatsMockApi } from "./admin-workflows.mock-stats.mjs";
import { state } from "./admin-workflows.state.mjs";

let browser;
let mockApi;
let nextProcess;
let apiUrl;
export let webUrl;
export let nextOutput = "";

export const onlyFlows =
	process.env.WEB_E2E_ONLY?.toLowerCase()
		.split(",")
		.map((name) => name.trim())
		.filter(Boolean) ?? [];
export let selectedFlowCount = 0;
const openContexts = new Set();
export const pageErrors = new WeakMap();

async function handleMockApi(request, response) {
	const url = new URL(request.url ?? "/", apiUrl);
	state.apiCalls.push(`${request.method} ${url.pathname}${url.search}`);
	if (handleStatsMockApi(request, response, url)) {
		return;
	}
	if (await handlePublicMockApi(request, response, url)) {
		return;
	}
	if (await handleAdminMockApi(request, response, url)) {
		return;
	}
	sendJson(
		request,
		response,
		{ error: `Unhandled mock endpoint: ${request.method} ${url.pathname}` },
		404
	);
}

async function findFreePort() {
	const server = createServer();
	return await new Promise((resolvePort, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			if (!address || typeof address === "string") {
				reject(new Error("Could not allocate an E2E port"));
				return;
			}
			server.close((error) =>
				error ? reject(error) : resolvePort(address.port)
			);
		});
	});
}

async function waitForNext() {
	const probeUrl = `${webUrl}/favicon.ico`;
	const deadline = Date.now() + 45_000;
	let lastError = "No response yet";
	while (Date.now() < deadline) {
		if (nextProcess.exitCode !== null) {
			throw new Error(
				`Next exited with ${nextProcess.exitCode}.\n${nextOutput}`
			);
		}
		try {
			const response = await fetch(probeUrl, {
				signal: AbortSignal.timeout(2000),
			});
			if (response.status < 500) {
				return;
			}
			lastError = `HTTP ${response.status}`;
		} catch (error) {
			lastError = error instanceof Error ? error.message : String(error);
		}
		await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
	}
	throw new Error(
		`Next failed its readiness probe: ${lastError}.\n${nextOutput}`
	);
}

/** A page signed in as `role`; `contextOptions` can add touch or a phone screen. */
export async function pageForRole(role, contextOptions = {}) {
	const context = await browser.newContext({
		viewport: { width: 1440, height: 900 },
		...contextOptions,
	});
	openContexts.add(context);
	if (role) {
		await context.addCookies([
			{ name: "e2e-role", value: role, url: webUrl, httpOnly: false },
			// Without one the site takes the browser for signed out, unasked.
			{ name: "better-auth.session_token", value: role, url: webUrl },
		]);
	}
	const page = await context.newPage();
	await page.route("**://api.dicebear.com/**", (route) =>
		route.fulfill({
			body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>',
			contentType: "image/svg+xml",
		})
	);
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") {
			errors.push(message.text());
		}
	});
	pageErrors.set(page, errors);
	page.setDefaultTimeout(10_000);
	page.setDefaultNavigationTimeout(30_000);
	return page;
}

export async function startBrowserFixture() {
	if (onlyFlows.length > 0 && selectedFlowCount === 0) {
		throw new Error(
			`No browser flow title matched WEB_E2E_ONLY=${onlyFlows.join(",")}`
		);
	}
	mockApi = createHttpServer((request, response) => {
		handleMockApi(request, response).catch((error) => {
			sendJson(
				request,
				response,
				{
					error: error instanceof Error ? error.message : String(error),
				},
				500
			);
		});
	});
	await new Promise((resolveListen, reject) => {
		mockApi.once("error", reject);
		mockApi.listen(0, "::", resolveListen);
	});
	const apiAddress = mockApi.address();
	if (!apiAddress || typeof apiAddress === "string") {
		throw new Error("Mock API did not expose its port");
	}
	apiUrl = `http://localhost:${apiAddress.port}`;
	const port = await findFreePort();
	webUrl = `http://localhost:${port}`;
	nextProcess = spawn(
		process.execPath,
		[nextBin, "dev", "--port", String(port)],
		{
			cwd: webRoot,
			env: {
				...process.env,
				// The advertising plans are off by default; these flows test them.
				NEXT_PUBLIC_ADS_ENABLED: "true",
				NEXT_PUBLIC_SERVER_URL: apiUrl,
				NEXT_TELEMETRY_DISABLED: "1",
				// The newsletter stays off, its default, whatever the shell or an
				// env file says: the flows expect no newsletter surface.
				NEWSLETTER_PUBLIC_ENABLED: "",
			},
			stdio: "pipe",
		}
	);
	nextProcess.stdout.on("data", (chunk) => {
		nextOutput = `${nextOutput}${chunk.toString()}`.slice(-12_000);
	});
	nextProcess.stderr.on("data", (chunk) => {
		nextOutput = `${nextOutput}${chunk.toString()}`.slice(-12_000);
	});
	await waitForNext();
	// WEB_E2E_BROWSER=webkit runs the flows in the engine of Safari.
	const engine = process.env.WEB_E2E_BROWSER === "webkit" ? webkit : chromium;
	browser = await engine.launch({ headless: true });
}

export async function stopBrowserFixture() {
	await Promise.all([...openContexts].map((context) => context.close()));
	await browser?.close();
	if (nextProcess && nextProcess.exitCode === null) {
		if (process.platform === "win32") {
			spawnSync("taskkill", ["/PID", String(nextProcess.pid), "/T", "/F"], {
				stdio: "ignore",
			});
		} else {
			nextProcess.kill("SIGTERM");
		}
	}
	if (mockApi?.listening) {
		mockApi.close();
		mockApi.closeAllConnections?.();
	}
}

let flowQueue = Promise.resolve();

export function flow(name, run) {
	if (
		onlyFlows.length > 0 &&
		!onlyFlows.some((item) => name.toLowerCase().includes(item))
	) {
		return;
	}
	selectedFlowCount += 1;
	const previousFlow = flowQueue;
	let releaseFlow;
	flowQueue = new Promise((resolveFlow) => {
		releaseFlow = resolveFlow;
	});
	it(name, async () => {
		await previousFlow;
		const contextsAtStart = new Set(openContexts);
		resetMockState();
		try {
			await run();
		} finally {
			try {
				const flowContexts = [...openContexts].filter(
					(context) => !contextsAtStart.has(context)
				);
				await Promise.allSettled(
					flowContexts.map(async (context) => {
						await context.close();
						openContexts.delete(context);
					})
				);
			} finally {
				releaseFlow();
			}
		}
	});
}
