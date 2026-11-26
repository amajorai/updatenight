const state = globalThis.__UPDATENIGHT_E2E_STATE__;

export async function discoverGitHubStars(count) {
	return Array.from({ length: Math.min(count, 3) }, (_, index) => ({
		url: `https://github.com/fixture/repository-${index + 1}`,
		rawText: `Fixture repository ${index + 1}`,
	}));
}

export async function runJob(jobId) {
	const job = state.scrapeJobs.find((candidate) => candidate._id === jobId);
	if (!job) return;
	job.status = "done";
	let extractedCount = 0;
	for (const source of state.rawSources.filter((candidate) => candidate.ref === jobId)) {
		source.processed = true;
		const existing = state.entries.some((entry) => entry.homepageUrl === source.url || entry.repoUrl === source.url);
		if (existing) continue;
		const id = state.idSequence++;
		const name = source.rawText?.trim() || new URL(source.url).pathname.split("/").filter(Boolean).at(-1) || "Imported fixture entry";
		state.entries.push({
			_id: `fixture-scraped-${id}`,
			kind: "tool",
			slug: `e2e-import-${id}`,
			name,
			tagline: `Imported from ${source.kind}`,
			description: "Deterministic browser fixture import.",
			homepageUrl: source.url,
			repoUrl: source.kind === "github" ? source.url : "",
			docsUrl: "",
			installSnippet: "",
			categories: ["Imported"],
			tags: [source.kind],
			pricing: "unknown",
			featured: false,
			status: "draft",
			aiProcessed: false,
			pendingRequests: 0,
			brandId: null,
			sponsored: false,
			screenshots: [],
			createdAt: new Date(),
		});
		extractedCount++;
	}
	job.extractedCount = extractedCount;
}

export async function ingestAllDiscordChannels() {}

export async function runOneJob(kind) {
	const source = state.rawSources.find((candidate) => candidate.kind === kind && !candidate.processed);
	if (!source) return { url: null, errors: [] };
	source.processed = true;
	return { url: source.url, errors: [] };
}

export async function ingestTelegramPosts() {}

export async function claimAndRun(kind) {
	const job = {
		_id: `scrape-job-${state.scrapeJobs.length + 1}`,
		status: "done",
		sourceKind: kind,
		inputSize: 0,
		extractedCount: 0,
		errors: [],
		createdAt: new Date(),
	};
	state.scrapeJobs.push(job);
	return job._id;
}

export async function backfillImages(limit) {
	const missing = state.entries.filter((entry) => !entry.ogImage).slice(0, limit);
	for (const entry of missing) entry.ogImage = "https://example.test/e2e-image.png";
	return { processed: missing.length, updated: missing.length, errors: 0 };
}
