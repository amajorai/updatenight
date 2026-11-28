// Listing route per catalog entry kind. MCP lives at `/mcp` (singular), while
// tools and skills are plural, and component libraries live at `/libraries`.
const KIND_LISTING_PATH: Record<string, string> = {
	tool: "/tools",
	skill: "/skills",
	mcp: "/mcp",
	"component-library": "/libraries",
	component: "/libraries",
};

export function kindListingPath(kind: string): string {
	return KIND_LISTING_PATH[kind] ?? "/tools";
}

export function categoryHref(kind: string, category: string): string {
	return `${kindListingPath(kind)}?category=${encodeURIComponent(category)}`;
}
