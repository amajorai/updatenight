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
		const browser = await chromium.launch({ headless: true });
		try {
			const page = await browser.newPage();
			await page.setViewportSize({ width: 1280, height: 720 });
			await page.goto(url, { timeout: 15_000, waitUntil: "domcontentloaded" });
			const buf = await page.screenshot({ type: "jpeg", quality: 85 });
			const key = `screenshots/${urlToKey(url)}.jpg`;
			const uploaded = await uploadToR2(buf, key, "image/jpeg");
			if (uploaded) {
				result.screenshot = uploaded;
			} else {
				// R2 not configured — store as data URL so the image isn't lost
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
