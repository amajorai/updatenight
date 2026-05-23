export interface SearchEntry {
	_id: string;
	categories: string[];
	featured: boolean;
	kind: "tool" | "skill" | "mcp";
	name: string;
	ogImage?: string;
	pricing: "free" | "freemium" | "paid" | "open-source" | "unknown";
	screenshots: string[];
	slug: string;
	sponsored: boolean;
	tagline: string;
}
