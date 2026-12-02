import { env } from "@updatenight/env/server";
import { isPublicRepo } from "@updatenight/types/github-visibility";
import { capturePageImages, extractReadmeImages } from "./images.ts";

const MAX_RETRIES = 3;

/**
 * A GitHub link whose repo is private or internal. Thrown past every
 * fallback, so no entry or story is ever made from it, not even from the
 * URL alone.
 */
export class PrivateRepoError extends Error {
	constructor(owner: string, repo: string) {
		super(`GitHub repo ${owner}/${repo} is not public; it is never read`);
		this.name = "PrivateRepoError";
	}
}
const RETRY_BASE_MS = 2000;

export async function withTimeout<T>(
	promise: Promise<T>,
	ms: number,
	label: string
): Promise<T> {
	let timer!: ReturnType<typeof setTimeout>;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`Timeout after ${ms}ms: ${label}`)),
			ms
		);
	});
	try {
		return await Promise.race([promise, timeout]);
	} finally {
		clearTimeout(timer);
	}
}

export async function withRetry<T>(
	fn: () => Promise<T>,
	_label: string
): Promise<T> {
	let lastErr: unknown;
	for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
		try {
			return await fn();
		} catch (err) {
			lastErr = err;
			const msg = err instanceof Error ? err.message : String(err);
			const isRateLimit =
				msg.includes("429") ||
				msg.includes("rate limit") ||
				msg.includes("quota") ||
				msg.includes("RESOURCE_EXHAUSTED");
			if (!isRateLimit && attempt > 0) {
				throw err;
			}
			const delay = RETRY_BASE_MS * 2 ** attempt;
			await new Promise((r) => setTimeout(r, delay));
		}
	}
	throw lastErr;
}

const GITHUB_REPO_RE = /^https?:\/\/github\.com\/([^/]+)\/([^/?#]+)/;

function parseRepoData(data: Record<string, unknown>): string[] {
	const parts: string[] = [];
	if (data.full_name) {
		parts.push(`Repository: ${data.full_name}`);
	}
	if (data.description) {
		parts.push(`Description: ${data.description}`);
	}
	if (data.homepage) {
		parts.push(`Homepage: ${data.homepage}`);
	}
	if (Array.isArray(data.topics) && data.topics.length > 0) {
		parts.push(`Topics: ${data.topics.join(", ")}`);
	}
	if (data.language) {
		parts.push(`Language: ${data.language}`);
	}
	if (data.html_url) {
		parts.push(`GitHub URL: ${data.html_url}`);
	}
	const license = data.license as Record<string, unknown> | null;
	if (license?.name) {
		parts.push(`License: ${license.name}`);
	}
	return parts;
}

async function fetchGitHubContent(
	owner: string,
	repo: string
): Promise<{ content: string; readmeMarkdown: string }> {
	// Public repositories only: the answers reach the model.
	const headers: Record<string, string> = {
		Accept: "application/vnd.github+json",
		...(env.GITHUB_PUBLIC_TOKEN
			? { Authorization: `token ${env.GITHUB_PUBLIC_TOKEN}` }
			: {}),
	};

	// The repo first: a private one stops here, before its README is read
	// and before any of its fields reach the model.
	const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
		headers,
	});
	if (!repoRes.ok) {
		return { content: "", readmeMarkdown: "" };
	}
	const data = (await repoRes.json()) as Record<string, unknown>;
	if (!isPublicRepo(data)) {
		throw new PrivateRepoError(owner, repo);
	}
	const parts = parseRepoData(data);

	let readmeMarkdown = "";
	const readmeRes = await fetch(
		`https://api.github.com/repos/${owner}/${repo}/readme`,
		{ headers }
	).catch(() => null);
	if (readmeRes?.ok) {
		const data = (await readmeRes.json()) as { content?: string };
		if (data.content) {
			readmeMarkdown = Buffer.from(data.content, "base64").toString("utf8");
			parts.push(`\nREADME:\n${readmeMarkdown.slice(0, 6000)}`);
		}
	}

	return { content: parts.join("\n"), readmeMarkdown };
}

export async function fetchPageContent(
	url: string
): Promise<{ rawHtml: string; pageContent: string; readmeMarkdown?: string }> {
	// GitHub repo pages are JS-rendered; use API for rich structured content + README
	const ghMatch = GITHUB_REPO_RE.exec(url);
	if (ghMatch) {
		const [, owner, repo] = ghMatch;
		try {
			const { content: pageContent, readmeMarkdown } = await withTimeout(
				fetchGitHubContent(owner, repo),
				20_000,
				`github-api ${url}`
			);
			return { rawHtml: "", pageContent, readmeMarkdown };
		} catch (error) {
			if (error instanceof PrivateRepoError) {
				throw error;
			}
			return { rawHtml: "", pageContent: `URL: ${url}` };
		}
	}

	try {
		const res = await withTimeout(fetch(url), 15_000, `fetch ${url}`);
		const rawHtml = await res.text();
		const pageContent = rawHtml.replace(/<[^>]+>/g, " ").slice(0, 8000);
		return { rawHtml, pageContent };
	} catch {
		return { rawHtml: "", pageContent: `URL: ${url}` };
	}
}

async function fetchHtmlForImages(url: string): Promise<string> {
	try {
		const res = await withTimeout(fetch(url), 12_000, `fetchHtml ${url}`);
		return await res.text();
	} catch {
		return "";
	}
}

export async function captureImages(
	homepageUrl: string,
	inputUrl: string,
	inputRawHtml: string,
	readmeMarkdown?: string
): Promise<{ ogImage?: string; screenshots: string[] }> {
	const isGithubInput = GITHUB_REPO_RE.test(inputUrl);
	const isGithubHomepage = GITHUB_REPO_RE.test(homepageUrl);

	// GitHub repo with no external site: use GitHub social preview + README images.
	// GitHub blocks headless browsers so Playwright always fails, skip it entirely.
	if (isGithubInput && isGithubHomepage) {
		const ghMatch = GITHUB_REPO_RE.exec(inputUrl);
		const githubOg = ghMatch
			? `https://opengraph.githubassets.com/1/${ghMatch[1]}/${ghMatch[2]}`
			: undefined;
		const readmeImages =
			readmeMarkdown && ghMatch
				? await extractReadmeImages(
						readmeMarkdown,
						`https://github.com/${ghMatch[1]}/${ghMatch[2]}`
					)
				: [];
		return {
			ogImage: githubOg,
			screenshots: [...(githubOg ? [githubOg] : []), ...readmeImages],
		};
	}

	// GitHub repo with external homepage: screenshot and OG from the real site
	if (isGithubInput && !isGithubHomepage) {
		const html = await fetchHtmlForImages(homepageUrl);
		return capturePageImages(homepageUrl, html).catch(
			(): { ogImage?: string; screenshots: string[] } => ({ screenshots: [] })
		);
	}

	// Non-GitHub: use already-fetched HTML
	return capturePageImages(inputUrl, inputRawHtml).catch(
		(): { ogImage?: string; screenshots: string[] } => ({ screenshots: [] })
	);
}

const EXTRACTION_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export async function getExtractionCache(key: string): Promise<unknown | null> {
	try {
		const { connectMongo, ExtractionCache } = await import("@updatenight/db");
		await connectMongo();
		const hit = await ExtractionCache.findOne({ url: key }).lean();
		if (!hit) {
			return null;
		}
		return (hit as unknown as { result: unknown }).result;
	} catch {
		return null;
	}
}

export async function setExtractionCache(
	key: string,
	modelId: string,
	result: unknown
): Promise<void> {
	try {
		const { connectMongo, ExtractionCache } = await import("@updatenight/db");
		await connectMongo();
		await ExtractionCache.findOneAndUpdate(
			{ url: key },
			{
				url: key,
				modelId,
				result,
				expiresAt: new Date(Date.now() + EXTRACTION_CACHE_TTL_MS),
			},
			{ upsert: true }
		);
	} catch {
		// cache write failure is non-fatal
	}
}
