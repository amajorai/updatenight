import { headers } from "next/headers";

export async function serverFetch<T>(
	path: string,
	init?: RequestInit
): Promise<T> {
	const h = await headers();
	const cookie = h.get("cookie") ?? "";
	const requestHeaders = new Headers(init?.headers);
	requestHeaders.set("cookie", cookie);
	const origin = h.get("origin");
	if (origin) {
		requestHeaders.set("origin", origin);
	}
	const res = await fetch(`${process.env.NEXT_PUBLIC_SERVER_URL}${path}`, {
		...init,
		headers: requestHeaders,
		cache: "no-store",
	});
	if (!res.ok) {
		throw new Error(`API error ${res.status}: ${path}`);
	}
	return res.json() as T;
}
