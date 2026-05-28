export async function fetchOgPreview(url: string): Promise<{
	ogTitle: string | null;
	ogDescription: string | null;
	ogImage: string | null;
}> {
	try {
		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL}/api/tool-requests/og-preview`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				credentials: "include",
				body: JSON.stringify({ url }),
			}
		);
		if (!res.ok) {
			return { ogTitle: null, ogDescription: null, ogImage: null };
		}
		return res.json() as Promise<{
			ogTitle: string | null;
			ogDescription: string | null;
			ogImage: string | null;
		}>;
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
	try {
		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL}/api/tool-requests`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				credentials: "include",
				body: JSON.stringify(data),
			}
		);
		return res.ok ? { ok: true } : { ok: false };
	} catch {
		return { ok: false };
	}
}
