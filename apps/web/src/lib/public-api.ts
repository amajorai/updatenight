import { ApiError } from "./api-error";

/**
 * The absolute API address of `path`, or null when NEXT_PUBLIC_SERVER_URL is
 * unset or does not make an absolute URL (a build without the API).
 */
export function publicApiUrl(path: string): string | null {
	const base = process.env.NEXT_PUBLIC_SERVER_URL?.trim();
	if (!base) {
		return null;
	}
	const url = `${base}${path}`;
	return URL.canParse(url) ? url : null;
}

/**
 * Fetch public catalog data without the visitor's cookies, so the answer can
 * be cached and shared (OG images, sitemap). Never use it for data that
 * depends on who is signed in.
 *
 * Without an API address it throws before calling fetch, and callers fall
 * back as for an API that is down. Handing Next.js an address that does not
 * parse (`undefined/api/...`) hangs a build: its fetch cache keys every such
 * address the same (an empty URL), takes that key's lock, and never releases
 * it when the request fails, so the next one waits forever (Next.js 16.4,
 * server/lib/patch-fetch.js and dedupe-fetch.js). generateSitemaps sends two
 * at once and stopped "Collecting page data" on every build without
 * NEXT_PUBLIC_SERVER_URL.
 */
export async function publicFetch<T>(
	path: string,
	{ revalidate }: { revalidate: number }
): Promise<T> {
	const url = publicApiUrl(path);
	if (!url) {
		throw new Error(`No API address (NEXT_PUBLIC_SERVER_URL) for ${path}`);
	}
	const res = await fetch(url, {
		next: { revalidate },
	});
	if (!res.ok) {
		throw new ApiError(res.status, path);
	}
	return (await res.json()) as T;
}
