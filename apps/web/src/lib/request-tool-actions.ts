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
}): Promise<void> {
	const res = await fetch(
		`${process.env.NEXT_PUBLIC_SERVER_URL}/api/tool-requests`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			credentials: "include",
			body: JSON.stringify(data),
		}
	);
	if (!res.ok) {
		throw new Error("Tool request could not be saved");
	}
}
