import { authMiddleware } from "@/middleware/auth";
import { createServerFn } from "@tanstack/react-start";

export const fetchOgPreview = createServerFn({ method: "POST" })
	.inputValidator((data: { url: string }) => data)
	.handler(async ({ data }) => {
		try {
			const res = await fetch(data.url, {
				headers: {
					"User-Agent":
						"Mozilla/5.0 (compatible; UpdateNight/1.0; +https://updatenight.com)",
				},
				signal: AbortSignal.timeout(6000),
			});
			if (!res.ok) return { ogTitle: null, ogDescription: null, ogImage: null };
			const html = await res.text();

			function getMeta(property: string): string | null {
				const byProperty = html.match(
					new RegExp(
						`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`,
						"i",
					),
				);
				if (byProperty?.[1]) return byProperty[1];
				const byPropertyReverse = html.match(
					new RegExp(
						`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`,
						"i",
					),
				);
				return byPropertyReverse?.[1] ?? null;
			}

			function getMetaName(name: string): string | null {
				const byName = html.match(
					new RegExp(
						`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`,
						"i",
					),
				);
				if (byName?.[1]) return byName[1];
				const byNameReverse = html.match(
					new RegExp(
						`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${name}["']`,
						"i",
					),
				);
				return byNameReverse?.[1] ?? null;
			}

			const ogTitle =
				getMeta("og:title") ??
				getMeta("twitter:title") ??
				html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ??
				null;
			const ogDescription =
				getMeta("og:description") ??
				getMeta("twitter:description") ??
				getMetaName("description") ??
				null;
			const ogImage =
				getMeta("og:image") ?? getMeta("twitter:image:src") ?? null;

			return { ogTitle, ogDescription, ogImage };
		} catch {
			return { ogTitle: null, ogDescription: null, ogImage: null };
		}
	});

export const submitToolRequest = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator(
		(data: {
			url: string;
			ogTitle?: string | null;
			ogDescription?: string | null;
			ogImage?: string | null;
			note?: string;
		}) => data,
	)
	.handler(async ({ data, context }) => {
		const { connectMongo, ToolRequest } = await import("@updatenight/db");
		await connectMongo();
		await ToolRequest.create({
			url: data.url,
			ogTitle: data.ogTitle ?? undefined,
			ogDescription: data.ogDescription ?? undefined,
			ogImage: data.ogImage ?? undefined,
			userId: context.session?.user.id ?? undefined,
			note: data.note ?? undefined,
			status: "pending",
		});
		return { ok: true };
	});

export const fetchToolRequests = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		const role =
			(context.session?.user as { role?: string })?.role ?? "user";
		if (role !== "admin" && role !== "editor") return [];
		const { connectMongo, ToolRequest } = await import("@updatenight/db");
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const items = (await ToolRequest.find({})
			.sort({ createdAt: -1 })
			.lean()) as any[];
		return items.map((r) => ({
			_id: r._id.toString() as string,
			url: r.url as string,
			ogTitle: (r.ogTitle ?? undefined) as string | undefined,
			ogDescription: (r.ogDescription ?? undefined) as string | undefined,
			ogImage: (r.ogImage ?? undefined) as string | undefined,
			userId: (r.userId ?? undefined) as string | undefined,
			note: (r.note ?? undefined) as string | undefined,
			status: (r.status as string) ?? "pending",
			createdAt: (r.createdAt as Date).toISOString(),
		}));
	});

export const markToolRequestReviewed = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data, context }) => {
		const role =
			(context.session?.user as { role?: string })?.role ?? "user";
		if (role !== "admin" && role !== "editor") return { ok: false };
		const { connectMongo, ToolRequest } = await import("@updatenight/db");
		await connectMongo();
		await ToolRequest.findByIdAndUpdate(data.id, { status: "reviewed" });
		return { ok: true };
	});
