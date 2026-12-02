"use server";

import { headers } from "next/headers";

const TITLE_REGEX = /<title[^>]*>([^<]+)<\/title>/i;

async function getSession() {
	try {
		const hdrs = await headers();
		const cookie = hdrs.get("cookie") ?? "";
		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL}/api/auth/get-session`,
			{
				headers: { cookie },
				cache: "no-store",
			}
		);
		if (!res.ok) {
			return null;
		}
		const data = (await res.json()) as {
			user?: { id?: string; role?: string };
		} | null;
		return data?.user ? data : null;
	} catch {
		return null;
	}
}

export async function fetchOgPreview(url: string): Promise<{
	ogTitle: string | null;
	ogDescription: string | null;
	ogImage: string | null;
}> {
	try {
		const res = await fetch(url, {
			headers: {
				"User-Agent":
					"Mozilla/5.0 (compatible; UpdateNight/1.0; +https://updatenight.com)",
			},
			signal: AbortSignal.timeout(6000),
		});
		if (!res.ok) {
			return { ogTitle: null, ogDescription: null, ogImage: null };
		}
		const html = await res.text();

		function getMeta(property: string): string | null {
			const byProperty = html.match(
				new RegExp(
					`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`,
					"i"
				)
			);
			if (byProperty?.[1]) {
				return byProperty[1];
			}
			const byPropertyReverse = html.match(
				new RegExp(
					`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`,
					"i"
				)
			);
			return byPropertyReverse?.[1] ?? null;
		}

		function getMetaName(name: string): string | null {
			const byName = html.match(
				new RegExp(
					`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`,
					"i"
				)
			);
			if (byName?.[1]) {
				return byName[1];
			}
			const byNameReverse = html.match(
				new RegExp(
					`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${name}["']`,
					"i"
				)
			);
			return byNameReverse?.[1] ?? null;
		}

		const ogTitle =
			getMeta("og:title") ??
			getMeta("twitter:title") ??
			html.match(TITLE_REGEX)?.[1]?.trim() ??
			null;
		const ogDescription =
			getMeta("og:description") ??
			getMeta("twitter:description") ??
			getMetaName("description") ??
			null;
		const ogImage = getMeta("og:image") ?? getMeta("twitter:image:src") ?? null;

		return { ogTitle, ogDescription, ogImage };
	} catch {
		return { ogTitle: null, ogDescription: null, ogImage: null };
	}
}

export async function submitToolRequest(data: {
	url: string;
	ogTitle?: string | null;
	ogDescription?: string | null;
	ogImage?: string | null;
	note?: string;
}): Promise<{ ok: boolean }> {
	const session = await getSession();
	const { connectMongo, ToolRequest } = await import("@updatenight/db");
	await connectMongo();
	await ToolRequest.create({
		url: data.url,
		ogTitle: data.ogTitle ?? undefined,
		ogDescription: data.ogDescription ?? undefined,
		ogImage: data.ogImage ?? undefined,
		userId: (session?.user as { id?: string })?.id ?? undefined,
		note: data.note ?? undefined,
		status: "pending",
	});
	return { ok: true };
}
