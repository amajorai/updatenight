export type SearchKind =
	| "tool"
	| "skill"
	| "mcp"
	| "component-library"
	| "component";
export type SearchPricing =
	| "free"
	| "freemium"
	| "paid"
	| "open-source"
	| "unknown"
	| null;

export interface SearchItem {
	componentLibrarySlug?: string;
	componentSlug?: string;
	entryId: string;
	kind: SearchKind;
	name: string;
	pricing: SearchPricing;
	score: number;
	slug: string;
	tagline: string;
}

export interface SearchResponse {
	blurred: boolean;
	items: SearchItem[];
	query: string;
	total: number;
}

const VALID_SLUG = /^[a-zA-Z0-9_-]{1,200}$/;
const MAX_RENDERED_ITEMS = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function hasSafeSlugs(item: SearchItem): boolean {
	return (
		VALID_SLUG.test(item.slug) &&
		(item.componentLibrarySlug === undefined ||
			VALID_SLUG.test(item.componentLibrarySlug)) &&
		(item.componentSlug === undefined || VALID_SLUG.test(item.componentSlug))
	);
}

function isSearchKind(value: unknown): value is SearchKind {
	return (
		value === "tool" ||
		value === "skill" ||
		value === "mcp" ||
		value === "component-library" ||
		value === "component"
	);
}

function isSearchPricing(value: unknown): value is SearchPricing {
	return (
		value === null ||
		value === "free" ||
		value === "freemium" ||
		value === "paid" ||
		value === "open-source" ||
		value === "unknown"
	);
}

function isSearchItem(value: unknown): value is SearchItem {
	return (
		isRecord(value) &&
		typeof value.entryId === "string" &&
		isSearchKind(value.kind) &&
		typeof value.name === "string" &&
		isSearchPricing(value.pricing) &&
		typeof value.score === "number" &&
		Number.isFinite(value.score) &&
		typeof value.slug === "string" &&
		typeof value.tagline === "string" &&
		(value.componentLibrarySlug === undefined ||
			typeof value.componentLibrarySlug === "string") &&
		(value.componentSlug === undefined ||
			typeof value.componentSlug === "string")
	);
}

export function parseSearchResponse(value: unknown): SearchResponse | null {
	if (!isRecord(value) || typeof value.blurred !== "boolean") {
		return null;
	}
	if (value.blurred) {
		return { blurred: true, items: [], query: "", total: 0 };
	}
	if (!Array.isArray(value.items) || typeof value.query !== "string") {
		return null;
	}
	const items: SearchItem[] = [];
	for (const item of value.items) {
		if (!isSearchItem(item)) {
			return null;
		}
		// A well-formed entry whose slug is not link-safe is left out, so one
		// odd slug cannot blank the whole result list.
		if (hasSafeSlugs(item)) {
			items.push(item);
		}
	}
	if (
		typeof value.total !== "number" ||
		!Number.isSafeInteger(value.total) ||
		value.total < 0
	) {
		return null;
	}
	return {
		blurred: false,
		items: items.slice(0, MAX_RENDERED_ITEMS),
		query: value.query,
		total: value.total,
	};
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function getEntryUrl(item: SearchItem): string {
	if (
		item.kind === "component" &&
		item.componentLibrarySlug &&
		item.componentSlug
	) {
		return `https://updatenight.com/libraries/${encodeURIComponent(item.componentLibrarySlug)}/${encodeURIComponent(item.componentSlug)}`;
	}
	if (item.kind === "component-library") {
		return `https://updatenight.com/libraries/${encodeURIComponent(item.slug)}`;
	}
	const section = item.kind === "mcp" ? "mcp" : `${item.kind}s`;
	return `https://updatenight.com/${section}/${encodeURIComponent(item.slug)}`;
}

function renderCard(item: SearchItem): string {
	const pricingLabels: Record<string, string> = {
		free: "Free",
		paid: "Paid",
		freemium: "Freemium",
	};
	const pricing = item.pricing ? pricingLabels[item.pricing] : undefined;
	const kind = escapeHtml(item.kind);
	return `<a href="${escapeHtml(getEntryUrl(item))}" target="_blank" rel="noopener noreferrer" class="card">
      <div style="color:#a78bfa;font-size:11px;text-transform:uppercase;margin-bottom:8px">${kind}${pricing ? ` · ${escapeHtml(pricing)}` : ""}</div>
      <div style="font-weight:600;font-size:14px;color:#fff;margin-bottom:5px;line-height:1.3">${escapeHtml(item.name)}</div>
      <div style="font-size:12px;color:#777;line-height:1.5">${escapeHtml(item.tagline)}</div>
    </a>`;
}

function renderBaseSearchResponse(data: SearchResponse): string {
	if (data.blurred) {
		return `<div class="empty"><div style="font-size:20px;margin-bottom:10px">🔒</div><div>Sign in to search the catalog</div></div>`;
	}
	if (data.items.length === 0) {
		return `<div class="empty">No results for <strong>"${escapeHtml(data.query)}"</strong></div>`;
	}
	const resultLabel = `${data.total} result${data.total === 1 ? "" : "s"}`;
	return `<div style="color:#555;font-size:12px;margin-bottom:14px">${resultLabel} for <span style="color:#aaa">"${escapeHtml(data.query)}"</span></div><div class="grid">${data.items.map(renderCard).join("")}</div>`;
}

export function renderSearchResponse(
	data: SearchResponse,
	selectedEntryIds: ReadonlySet<string> = new Set()
): string {
	const base = renderBaseSearchResponse(data);
	if (data.blurred || data.items.length === 0) {
		return base;
	}

	const selectedCount = selectedEntryIds.size;
	const selectionControls = data.items
		.map((item) => {
			const selected = selectedEntryIds.has(item.entryId);
			const pressed = selected ? "true" : "false";
			const label = selected ? "Selected" : "Select";
			return `<button type="button" class="select-button" data-action="toggle-selection" data-entry-id="${escapeHtml(item.entryId)}" aria-pressed="${pressed}">${label} ${escapeHtml(item.name)}</button>`;
		})
		.join("");
	const submit =
		selectedCount > 0
			? `<button type="button" class="send-selection" data-action="send-selection">Use ${selectedCount} selected</button>`
			: "";
	return `${base}<div class="selection-controls" aria-label="Select items for the assistant">${selectionControls}</div>${submit}`;
}
