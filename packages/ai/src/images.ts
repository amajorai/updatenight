import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "@updatenight/env/server";

const META_TAG_RE = /<meta\b[^<>]*>/gi;
const OG_IMAGE_PROPERTY_RE = /\bproperty=["']og:image["']/i;
const CONTENT_ATTR_RE = /\bcontent=["']([^"']+)["']/i;
const URL_PROTO_RE = /^https?:\/\//;
const URL_UNSAFE_RE = /[^a-z0-9]/gi;

const README_IMG_RE = /!\[[^[\]]*\]\(([^)\s"']+)/g;
const BADGE_HOST_RE =
	/shields\.io|badgen\.net|img\.shields\.io|github\.com\/[^/]+\/[^/]+\/(?:workflows|actions\/workflows|badge)/i;
const JUNK_PATH_RE = /(?:^|\/)(?:logo|icon|avatar|badge|favicon)[^/]*$/i;
const SVG_EXT_RE = /\.svg(?:[?#].*)?$/i;

/** The content of the first og:image meta tag, whatever the attribute order. */
function ogImageContent(html: string): string | undefined {
	for (const [tag] of html.matchAll(META_TAG_RE)) {
		const content = OG_IMAGE_PROPERTY_RE.test(tag)
			? CONTENT_ATTR_RE.exec(tag)?.[1]
			: undefined;
		if (content) {
			return content;
		}
	}
	return;
}

function parseOgImage(html: string, pageUrl: string): string | undefined {
	const raw = ogImageContent(html);
	if (!raw) {
		return;
	}

	try {
		return new URL(raw, pageUrl).toString();
	} catch {
		return;
	}
}

function isJunkImageUrl(url: string): boolean {
	try {
		const { pathname } = new URL(url);
		return SVG_EXT_RE.test(pathname) || JUNK_PATH_RE.test(pathname);
	} catch {
		return true;
	}
}

function getS3Client(): S3Client | null {
	if (
		!(
			env.R2_ACCOUNT_ID &&
			env.R2_ACCESS_KEY_ID &&
			env.R2_SECRET_ACCESS_KEY &&
			env.R2_BUCKET
		)
	) {
		return null;
	}
	return new S3Client({
		region: "auto",
		endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
		credentials: {
			accessKeyId: env.R2_ACCESS_KEY_ID,
			secretAccessKey: env.R2_SECRET_ACCESS_KEY,
		},
	});
}

/** Whether every R2 setting the upload helper needs is present. */
export function isR2Configured(): boolean {
	return Boolean(env.R2_PUBLIC_URL && env.R2_BUCKET && getS3Client());
}

/**
 * Uploads one object to the R2 bucket and returns its public URL, or null
 * when R2 is not configured.
 */
export async function uploadToR2(
	buffer: Uint8Array,
	key: string,
	contentType: string
): Promise<string | null> {
	if (!env.R2_PUBLIC_URL) {
		return null;
	}
	const client = getS3Client();
	if (!(client && env.R2_BUCKET)) {
		return null;
	}

	await client.send(
		new PutObjectCommand({
			Bucket: env.R2_BUCKET,
			Key: key,
			Body: buffer,
			ContentType: contentType,
		})
	);

	return `${env.R2_PUBLIC_URL}/${key}`;
}

function urlToKey(url: string): string {
	return url
		.replace(URL_PROTO_RE, "")
		.replace(URL_UNSAFE_RE, "-")
		.toLowerCase()
		.slice(0, 80);
}

function getImageExt(contentType: string): string {
	if (contentType.includes("png")) {
		return "png";
	}
	if (contentType.includes("gif")) {
		return "gif";
	}
	if (contentType.includes("webp")) {
		return "webp";
	}
	return "jpg";
}

async function fetchAndUploadImage(
	imgUrl: string,
	keyPrefix: string
): Promise<string | null> {
	try {
		const res = await fetch(imgUrl, { signal: AbortSignal.timeout(8000) });
		if (!res.ok) {
			return null;
		}
		const ct = res.headers.get("content-type") ?? "";
		if (!ct.startsWith("image/")) {
			return null;
		}
		const buf = new Uint8Array(await res.arrayBuffer());
		const ext = getImageExt(ct);
		const key = `${keyPrefix}/${urlToKey(imgUrl)}.${ext}`;
		const uploaded = await uploadToR2(buf, key, ct);
		return uploaded ?? imgUrl;
	} catch {
		return null;
	}
}

export async function extractReadmeImages(
	markdown: string,
	baseUrl: string
): Promise<string[]> {
	const rawUrls: string[] = [];
	const seen = new Set<string>();
	for (const match of markdown.matchAll(README_IMG_RE)) {
		const rawUrl = match[1];
		if (BADGE_HOST_RE.test(rawUrl)) {
			continue;
		}
		try {
			const resolved = new URL(rawUrl, baseUrl).toString();
			if (!(seen.has(resolved) || isJunkImageUrl(resolved))) {
				seen.add(resolved);
				rawUrls.push(resolved);
			}
		} catch {
			// skip invalid URLs
		}
		if (rawUrls.length >= 5) {
			break;
		}
	}
	const results = await Promise.all(
		rawUrls.map((u) => fetchAndUploadImage(u, "content"))
	);
	return results.filter((u): u is string => u !== null);
}

export async function capturePageImages(
	url: string,
	html: string
): Promise<{ ogImage?: string; screenshots: string[] }> {
	const result: { ogImage?: string; screenshots: string[] } = {
		screenshots: [],
	};

	const ogUrl = parseOgImage(html, url);
	if (ogUrl) {
		try {
			const res = await fetch(ogUrl, { signal: AbortSignal.timeout(8000) });
			const buf = new Uint8Array(await res.arrayBuffer());
			const ct = res.headers.get("content-type") ?? "image/jpeg";
			const ext = getImageExt(ct);
			const key = `og/${urlToKey(url)}.${ext}`;
			const uploaded = await uploadToR2(buf, key, ct);
			result.ogImage = uploaded ?? ogUrl;
		} catch {
			result.ogImage = ogUrl;
		}
	}

	try {
		const { chromium } = await import("playwright");
		const browser = await chromium.launch({
			headless: true,
			args: [
				"--no-sandbox",
				"--disable-setuid-sandbox",
				"--disable-blink-features=AutomationControlled",
				"--disable-infobars",
			],
		});
		try {
			const context = await browser.newContext({
				userAgent:
					"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
				locale: "en-US",
				viewport: { width: 1280, height: 720 },
				extraHTTPHeaders: {
					"Accept-Language": "en-US,en;q=0.9",
					Accept:
						"text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
				},
			});
			await context.addInitScript(() => {
				Object.defineProperty(navigator, "webdriver", { get: () => undefined });
			});
			const page = await context.newPage();
			try {
				await page.goto(url, {
					timeout: 20_000,
					waitUntil: "domcontentloaded",
				});
			} catch {
				// timeout ok — try screenshot anyway
			}
			await page
				.waitForLoadState("networkidle", { timeout: 5000 })
				// biome-ignore lint/suspicious/noEmptyBlockStatements: non-fatal timeout
				.catch(() => {});

			// Full-page viewport screenshot
			const buf = await page.screenshot({ type: "jpeg", quality: 85 });
			const key = `screenshots/${urlToKey(url)}.jpg`;
			const uploaded = await uploadToR2(buf, key, "image/jpeg");
			const screenshotUrl =
				uploaded ??
				`data:image/jpeg;base64,${Buffer.from(buf).toString("base64")}`;
			result.screenshots.push(screenshotUrl);

			// Extract content images from the DOM (large images, no logos/badges).
			// Regex literals must be inline inside evaluate — no module scope access.
			const domUrls = (await page.evaluate(() => {
				// biome-ignore lint/performance/useTopLevelRegex: serialized to browser context
				const junkSrcRe = /logo|icon|avatar|badge|favicon|spinner|placeholder/i;
				// biome-ignore lint/performance/useTopLevelRegex: serialized to browser context
				const junkAltRe = /logo|icon|avatar|badge/i;
				return Array.from(document.querySelectorAll("img"))
					.filter((img) => {
						if (
							!img.complete ||
							img.naturalWidth < 300 ||
							img.naturalHeight < 150
						) {
							return false;
						}
						if (!img.src.startsWith("http")) {
							return false;
						}
						if (junkSrcRe.test(img.src)) {
							return false;
						}
						if (junkAltRe.test(img.alt)) {
							return false;
						}
						return true;
					})
					.sort(
						(a, b) =>
							b.naturalWidth * b.naturalHeight -
							a.naturalWidth * a.naturalHeight
					)
					.slice(0, 4)
					.map((img) => img.src);
			})) as string[];

			const domResults = await Promise.all(
				domUrls
					.filter((u) => u !== result.ogImage)
					.map((u) => fetchAndUploadImage(u, "content"))
			);
			for (const u of domResults) {
				if (u) {
					result.screenshots.push(u);
				}
			}

			await context.close();
		} finally {
			await browser.close();
		}
	} catch {
		// screenshot is optional — fails gracefully if playwright unavailable
	}

	return result;
}
