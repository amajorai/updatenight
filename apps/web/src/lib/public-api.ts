import { ApiError } from "./api-error";

/**
 * Fetch public catalog data without the visitor's cookies, so the answer can
 * be cached and shared (OG images, sitemap). Never use it for data that
 * depends on who is signed in.
 */
export async function publicFetch<T>(
	path: string,
	{ revalidate }: { revalidate: number }
): Promise<T> {
	const res = await fetch(`${process.env.NEXT_PUBLIC_SERVER_URL}${path}`, {
		next: { revalidate },
	});
	if (!res.ok) {
		throw new ApiError(res.status, path);
	}
	return (await res.json()) as T;
}
