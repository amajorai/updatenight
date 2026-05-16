import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "@updatenight/env/server";

const OG_IMAGE_RE1 =
	/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i;
const OG_IMAGE_RE2 =
	/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i;
const URL_PROTO_RE = /^https?:\/\//;
const URL_UNSAFE_RE = /[^a-z0-9]/gi;

function parseOgImage(html: string, pageUrl: string): string | undefined {
	const match = html.match(OG_IMAGE_RE1) ?? html.match(OG_IMAGE_RE2);

	const raw = match?.[1];
	if (!raw) {
		return;
	}

	try {
		return new URL(raw, pageUrl).toString();
	} catch {
		return;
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

async function uploadToR2(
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

export async function capturePageImages(
	url: string,
	html: string
): Promise<{ ogImage?: string; screenshot?: string }> {
	const result: { ogImage?: string; screenshot?: string } = {};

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
			// Wait for JS-rendered content to settle
			await page
				.waitForLoadState("networkidle", { timeout: 5000 })
				.catch(() => {
					// networkidle timeout is non-fatal — screenshot proceeds anyway
				});
			const buf = await page.screenshot({ type: "jpeg", quality: 85 });
			await context.close();
			const key = `screenshots/${urlToKey(url)}.jpg`;
			const uploaded = await uploadToR2(buf, key, "image/jpeg");
			if (uploaded) {
				result.screenshot = uploaded;
			} else {
				const b64 = Buffer.from(buf).toString("base64");
				result.screenshot = `data:image/jpeg;base64,${b64}`;
			}
		} finally {
			await browser.close();
		}
	} catch {
		// screenshot is optional — fails gracefully if playwright unavailable
	}

	return result;
}
