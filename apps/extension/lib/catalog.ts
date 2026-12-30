import { WEB_BASE } from "./site";

export function normalizeCatalogUrl(value: string): string {
	try {
		const url = new URL(value);
		if (url.protocol !== "http:" && url.protocol !== "https:") {
			return value;
		}
		const host = url.port ? `${url.hostname}:${url.port}` : url.hostname;
		const path = url.pathname.replace(/\/+$/, "");
		return `${url.protocol}//${host}${path}`;
	} catch {
		return value;
	}
}

export function getCatalogEntryUrl(kind: string, slug: string): string | null {
	const path =
		kind === "tool"
			? "tools"
			: kind === "skill"
				? "skills"
				: kind === "mcp"
					? "mcp"
					: kind === "component-library"
						? "libraries"
						: null;
	if (!path || !slug) {
		return null;
	}
	return `${WEB_BASE}/${path}/${encodeURIComponent(slug)}`;
}

export function escapeCatalogText(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}
