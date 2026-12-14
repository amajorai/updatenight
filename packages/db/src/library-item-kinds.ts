/**
 * The kinds and sources of a page saved to the private library from the
 * browser extension. Kept apart from the model so the API can check input
 * without loading mongoose.
 */
export const LIBRARY_ITEM_TYPES = [
	"tool",
	"repo",
	"mcp",
	"skill",
	"component",
	"article",
	"news",
	"video",
] as const;

export const LIBRARY_ITEM_SOURCES = [
	"popup",
	"context-page",
	"context-link",
	"context-image",
	"context-selection",
	"shortcut",
	"page-card",
] as const;
