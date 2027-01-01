import { NextResponse } from "next/server";

/**
 * The image optimizer keeps the smaller copies of a picture for a week. A
 * photo of a post can stop being public before that: its post was deleted or
 * an edit took it out (packages/api/src/lib/hidden-photos.ts). So a copy of
 * such a photo is only shown while the photo itself can still be opened.
 */

/** Where the photos of posts are kept in the public bucket. */
const POST_PHOTO = /^\/posts\/[^/]+\/[0-9a-f-]{36}\.(?:gif|jpg|png|webp)$/;
/** How long a photo counts as there after a look. */
const SEEN_MS = 15 * 1000;
const MAX_SEEN = 2000;
const LOOK_TIMEOUT_MS = 2000;
const GONE = new Set([404, 410]);

/** Photos that were there, with when the next look is due. */
const seen = new Map<string, number>();

function isOurBucket(hostname: string): boolean {
	const bucket = process.env.R2_PUBLIC_URL;
	return bucket && URL.canParse(bucket)
		? new URL(bucket).hostname === hostname
		: hostname.endsWith(".r2.dev");
}

/** The address of the photo whose smaller copy is asked for, if it is one. */
function photoOf(asked: URL): string | null {
	const address = asked.searchParams.get("url");
	if (!(address && URL.canParse(address))) {
		return null;
	}
	const { hostname, href, pathname, protocol } = new URL(address);
	return protocol === "https:" &&
		POST_PHOTO.test(pathname) &&
		isOurBucket(hostname)
		? href
		: null;
}

async function isGone(photo: string): Promise<boolean> {
	const now = Date.now();
	if ((seen.get(photo) ?? 0) > now) {
		return false;
	}
	try {
		const answer = await fetch(photo, {
			cache: "no-store",
			method: "HEAD",
			redirect: "manual",
			signal: AbortSignal.timeout(LOOK_TIMEOUT_MS),
		});
		if (GONE.has(answer.status)) {
			seen.delete(photo);
			return true;
		}
	} catch {
		// A bucket that does not answer says nothing about the photo.
	}
	if (seen.size >= MAX_SEEN) {
		seen.clear();
	}
	seen.set(photo, now + SEEN_MS);
	return false;
}

/** "Not found" for a smaller copy of a photo that is not public any more. */
export async function removedPhoto(asked: URL): Promise<NextResponse | null> {
	const photo = photoOf(asked);
	if (!(photo && (await isGone(photo)))) {
		return null;
	}
	return new NextResponse(null, {
		headers: { "cache-control": "no-store" },
		status: 404,
	});
}
