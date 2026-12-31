/**
 * The fixed catalog taxonomy. Entries carry 1 to 3 of these display names in
 * `categories`; anything finer goes into `tags`. The list follows the real
 * data: the Discord channel names (tools, dev, ml-ai, design, oss, cloud,
 * data, security, game, iot, mobile, blockchain, ar-vr) and the categories
 * the first catalog import produced.
 */
export const CATALOG_CATEGORIES = [
	{ name: "LLMs and Models", slug: "llms-and-models" },
	{ name: "AI Agents", slug: "ai-agents" },
	{ name: "Coding Assistants", slug: "coding-assistants" },
	{ name: "Agent Skills", slug: "agent-skills" },
	{ name: "MCP", slug: "mcp" },
	{ name: "RAG and Search", slug: "rag-and-search" },
	{ name: "Machine Learning", slug: "machine-learning" },
	{ name: "Developer Tools", slug: "developer-tools" },
	{ name: "UI Components", slug: "ui-components" },
	{ name: "Design", slug: "design" },
	{ name: "Frontend", slug: "frontend" },
	{ name: "Backend", slug: "backend" },
	{ name: "Databases", slug: "databases" },
	{ name: "DevOps and Cloud", slug: "devops-and-cloud" },
	{ name: "Security", slug: "security" },
	{ name: "Data and Analytics", slug: "data-and-analytics" },
	{ name: "Mobile", slug: "mobile" },
	{ name: "Mobile Apps", slug: "mobile-apps" },
	{ name: "Desktop and OS", slug: "desktop-and-os" },
	{ name: "Game Dev", slug: "game-dev" },
	{ name: "Audio and Voice", slug: "audio-and-voice" },
	{ name: "Image and Video", slug: "image-and-video" },
	{ name: "Productivity", slug: "productivity" },
	{ name: "Automation", slug: "automation" },
	{ name: "Hardware and IoT", slug: "hardware-and-iot" },
	{ name: "AR and VR", slug: "ar-and-vr" },
	{ name: "Web3", slug: "web3" },
	{ name: "Learning", slug: "learning" },
] as const;

export type CatalogCategory = (typeof CATALOG_CATEGORIES)[number]["name"];
export type CatalogCategorySlug = (typeof CATALOG_CATEGORIES)[number]["slug"];

export const CATALOG_CATEGORY_NAMES = CATALOG_CATEGORIES.map(
	(category) => category.name
) as readonly CatalogCategory[];

export const MAX_ENTRY_CATEGORIES = 3;

const NON_WORD_RE = /[^a-z0-9+#]+/g;
const AMPERSAND_RE = /&/g;
const PLURAL_RE = /s$/;
const PLUS_OR_HASH_RE = /[+#]/g;

function categoryKey(value: string): string {
	return value
		.toLowerCase()
		.replace(AMPERSAND_RE, " and ")
		.replace(NON_WORD_RE, " ")
		.trim()
		.replace(/\s+/g, " ");
}

/**
 * Deterministic synonyms, keyed by `categoryKey`. Covers what the first
 * import produced; the long tail goes through one batched model call in
 * `bun run bulk normalize-categories`.
 */
const SYNONYMS: Record<string, CatalogCategory> = {
	// LLMs and Models
	llm: "LLMs and Models",
	llms: "LLMs and Models",
	"large language models": "LLMs and Models",
	models: "LLMs and Models",
	"ai models": "LLMs and Models",
	"foundation models": "LLMs and Models",
	"open weight models": "LLMs and Models",
	"local llm": "LLMs and Models",
	"on device llm": "LLMs and Models",
	inference: "LLMs and Models",
	"model serving": "LLMs and Models",
	serving: "LLMs and Models",
	"llm infrastructure": "LLMs and Models",
	"llm ops": "LLMs and Models",
	"vision language models": "LLMs and Models",
	"transformer models": "LLMs and Models",
	moe: "LLMs and Models",
	"model discovery": "LLMs and Models",
	multimodal: "LLMs and Models",
	"ai client": "LLMs and Models",
	"chat client": "LLMs and Models",
	"chat interface": "LLMs and Models",
	chatbot: "LLMs and Models",
	"chat bots": "LLMs and Models",
	tokenization: "LLMs and Models",
	// AI Agents
	agents: "AI Agents",
	agent: "AI Agents",
	"ai agent": "AI Agents",
	"agent framework": "AI Agents",
	"agent frameworks": "AI Agents",
	"agentic frameworks": "AI Agents",
	"agent infrastructure": "AI Agents",
	"agent orchestration": "AI Agents",
	"agent tools": "AI Agents",
	"agent tooling": "AI Agents",
	"agent harness": "AI Agents",
	"agent hosting": "AI Agents",
	"agent development": "AI Agents",
	"agent workflows": "AI Agents",
	"agentic workflows": "AI Agents",
	"ai agent tools": "AI Agents",
	"ai agent integration": "AI Agents",
	"multi agent": "AI Agents",
	"multi agent system": "AI Agents",
	"meta agent": "AI Agents",
	"browser agents": "AI Agents",
	"personal assistant": "AI Agents",
	"desktop assistant": "AI Agents",
	memory: "AI Agents",
	sandbox: "AI Agents",
	sandboxing: "AI Agents",
	// Coding Assistants
	"code generation": "Coding Assistants",
	"code gen": "Coding Assistants",
	"coding agent": "Coding Assistants",
	"coding agents": "Coding Assistants",
	"ai coding agents": "Coding Assistants",
	"coding assistant": "Coding Assistants",
	"ai coding": "Coding Assistants",
	"claude code": "Coding Assistants",
	"claude code plugins": "Coding Assistants",
	"code review": "Coding Assistants",
	"spec driven development": "Coding Assistants",
	// Agent Skills
	"agent skill": "Agent Skills",
	"claude code skills": "Agent Skills",
	"claude skill": "Agent Skills",
	"claude skills": "Agent Skills",
	"skill management": "Agent Skills",
	"skill discovery": "Agent Skills",
	skills: "Agent Skills",
	// MCP
	"mcp server": "MCP",
	"mcp servers": "MCP",
	"model context protocol": "MCP",
	// RAG and Search
	rag: "RAG and Search",
	search: "RAG and Search",
	"code search": "RAG and Search",
	"vector db": "RAG and Search",
	"vector database": "RAG and Search",
	embedding: "RAG and Search",
	embeddings: "RAG and Search",
	"knowledge graph": "RAG and Search",
	"web scraping": "RAG and Search",
	"document processing": "RAG and Search",
	ocr: "RAG and Search",
	// Machine Learning
	ml: "Machine Learning",
	"ml ai": "Machine Learning",
	"ml infrastructure": "Machine Learning",
	"computer vision": "Machine Learning",
	training: "Machine Learning",
	"fine tuning": "Machine Learning",
	automl: "Machine Learning",
	evaluation: "Machine Learning",
	benchmarking: "Machine Learning",
	benchmarks: "Machine Learning",
	nlp: "Machine Learning",
	"recommendation systems": "Machine Learning",
	research: "Machine Learning",
	"ai engineering": "Machine Learning",
	"ai infrastructure": "Machine Learning",
	// Developer Tools
	"dev tools": "Developer Tools",
	devtools: "Developer Tools",
	"development tools": "Developer Tools",
	"developer experience": "Developer Tools",
	cli: "Developer Tools",
	"cli tool": "Developer Tools",
	"cli tools": "Developer Tools",
	terminal: "Developer Tools",
	shell: "Developer Tools",
	editor: "Developer Tools",
	ide: "Developer Tools",
	debugging: "Developer Tools",
	testing: "Developer Tools",
	"code analysis": "Developer Tools",
	"code intelligence": "Developer Tools",
	"code quality": "Developer Tools",
	"static analysis": "Developer Tools",
	"version control": "Developer Tools",
	"package manager": "Developer Tools",
	"development environment": "Developer Tools",
	"programming language": "Developer Tools",
	"esoteric language": "Developer Tools",
	documentation: "Developer Tools",
	"developer portal": "Developer Tools",
	"reverse engineering": "Developer Tools",
	sdk: "Developer Tools",
	typescript: "Developer Tools",
	javascript: "Developer Tools",
	"javascript library": "Developer Tools",
	python: "Developer Tools",
	rust: "Developer Tools",
	net: "Developer Tools",
	tooling: "Developer Tools",
	utilities: "Developer Tools",
	utility: "Developer Tools",
	tools: "Developer Tools",
	"ai tools": "Developer Tools",
	dev: "Developer Tools",
	oss: "Developer Tools",
	"open source": "Developer Tools",
	// UI Components
	ui: "UI Components",
	components: "UI Components",
	"ui library": "UI Components",
	"ui component library": "UI Components",
	"component library": "UI Components",
	"design system": "UI Components",
	"generative ui": "UI Components",
	"loading states": "UI Components",
	tailwind: "UI Components",
	// Design
	typography: "Design",
	"text layout": "Design",
	"web animation": "Design",
	animation: "Design",
	figma: "Design",
	// Frontend
	react: "Frontend",
	"react native": "Mobile",
	"web framework": "Frontend",
	"frontend frameworks": "Frontend",
	"typescript framework": "Frontend",
	"full stack": "Frontend",
	pwa: "Frontend",
	"web platform": "Frontend",
	// Backend
	api: "Backend",
	apis: "Backend",
	runtime: "Backend",
	"node js": "Backend",
	authentication: "Backend",
	identity: "Backend",
	cms: "Backend",
	"headless cms": "Backend",
	"content management": "Backend",
	messaging: "Backend",
	"distributed systems": "Backend",
	"system design": "Backend",
	storage: "Backend",
	filesystem: "Backend",
	proxy: "Backend",
	networking: "Backend",
	// Databases
	database: "Databases",
	nosql: "Databases",
	postgresql: "Databases",
	postgres: "Databases",
	migrations: "Databases",
	sql: "Databases",
	// DevOps and Cloud
	devops: "DevOps and Cloud",
	cloud: "DevOps and Cloud",
	"cloud infrastructure": "DevOps and Cloud",
	infrastructure: "DevOps and Cloud",
	"infrastructure as code": "DevOps and Cloud",
	deployment: "DevOps and Cloud",
	docker: "DevOps and Cloud",
	"ci cd automation": "DevOps and Cloud",
	"github actions": "DevOps and Cloud",
	observability: "DevOps and Cloud",
	monitoring: "DevOps and Cloud",
	logging: "DevOps and Cloud",
	"platform engineering": "DevOps and Cloud",
	"self hosted": "DevOps and Cloud",
	performance: "DevOps and Cloud",
	pipelines: "DevOps and Cloud",
	// Security
	"web application security": "Security",
	"supply chain": "Security",
	compliance: "Security",
	"policy enforcement": "Security",
	"password management": "Security",
	"anti detection": "Security",
	// Data and Analytics
	data: "Data and Analytics",
	analytics: "Data and Analytics",
	"usage analytics": "Data and Analytics",
	"data registry": "Data and Analytics",
	finance: "Data and Analytics",
	// Mobile Apps: products with an app for your phone. Mobile is about making them.
	"mobile app": "Mobile Apps",
	"phone app": "Mobile Apps",
	"ios app": "Mobile Apps",
	"iphone app": "Mobile Apps",
	"android app": "Mobile Apps",
	// Mobile
	ios: "Mobile",
	android: "Mobile",
	"mobile development": "Mobile",
	"mobile ai": "Mobile",
	"mobile client": "Mobile",
	"ios development": "Mobile",
	"app store optimization": "Mobile",
	sideloading: "Mobile",
	"phone automation": "Mobile",
	// Desktop and OS
	macos: "Desktop and OS",
	"macos utilities": "Desktop and OS",
	"desktop app": "Desktop and OS",
	"desktop apps": "Desktop and OS",
	"desktop development": "Desktop and OS",
	"tauri plugin": "Desktop and OS",
	"cross platform": "Desktop and OS",
	"remote control": "Desktop and OS",
	customization: "Desktop and OS",
	linux: "Desktop and OS",
	windows: "Desktop and OS",
	// Game Dev
	game: "Game Dev",
	games: "Game Dev",
	"game development": "Game Dev",
	gaming: "Game Dev",
	simulation: "Game Dev",
	// Audio and Voice
	audio: "Audio and Voice",
	voice: "Audio and Voice",
	"speech to text": "Audio and Voice",
	"text to speech": "Audio and Voice",
	"meeting transcription": "Audio and Voice",
	music: "Audio and Voice",
	// Image and Video
	"image generation": "Image and Video",
	"image processing": "Image and Video",
	"video editing": "Image and Video",
	"video processing": "Image and Video",
	"background removal": "Image and Video",
	"photo editor": "Image and Video",
	"content creation": "Image and Video",
	presentation: "Image and Video",
	// Productivity
	"knowledge management": "Productivity",
	"note taking": "Productivity",
	"project management": "Productivity",
	"issue tracking": "Productivity",
	collaboration: "Productivity",
	communication: "Productivity",
	"document management": "Productivity",
	markdown: "Productivity",
	"file transfer": "Productivity",
	"url shortener": "Productivity",
	"legal tech": "Productivity",
	"local first": "Productivity",
	// Automation
	"workflow automation": "Automation",
	workflow: "Automation",
	"browser automation": "Automation",
	"web automation": "Automation",
	"desktop automation": "Automation",
	"telegram bot": "Automation",
	// Hardware and IoT
	hardware: "Hardware and IoT",
	iot: "Hardware and IoT",
	robotics: "Hardware and IoT",
	"embedded systems": "Hardware and IoT",
	"vision language action": "Hardware and IoT",
	// AR and VR
	"ar vr": "AR and VR",
	ar: "AR and VR",
	vr: "AR and VR",
	xr: "AR and VR",
	// Web3
	blockchain: "Web3",
	crypto: "Web3",
	// Learning
	education: "Learning",
	tutorial: "Learning",
	tutorials: "Learning",
	"learning resources": "Learning",
	"study notes": "Learning",
	"interview prep": "Learning",
	algorithms: "Learning",
	guides: "Learning",
	courses: "Learning",
};

const BY_KEY = new Map<string, CatalogCategory>();
for (const category of CATALOG_CATEGORIES) {
	BY_KEY.set(categoryKey(category.name), category.name);
	BY_KEY.set(categoryKey(category.slug), category.name);
}
for (const [key, value] of Object.entries(SYNONYMS)) {
	if (!BY_KEY.has(key)) {
		BY_KEY.set(key, value);
	}
}

/**
 * Maps a free-text category onto the taxonomy, or returns null when no
 * deterministic match exists. Case, punctuation, "&" and a plural "s" do
 * not matter.
 */
export function normalizeCategory(input: string): CatalogCategory | null {
	const key = categoryKey(input);
	if (!key) {
		return null;
	}
	return BY_KEY.get(key) ?? BY_KEY.get(key.replace(PLURAL_RE, "")) ?? null;
}

export function isCatalogCategory(value: string): value is CatalogCategory {
	return (CATALOG_CATEGORY_NAMES as readonly string[]).includes(value);
}

export function categorySlug(name: CatalogCategory): CatalogCategorySlug {
	const found = CATALOG_CATEGORIES.find((category) => category.name === name);
	return (found?.slug ?? "developer-tools") as CatalogCategorySlug;
}

/** Category slugs the deals page once used for a directory category. */
const OLD_DEAL_CATEGORY_SLUGS = new Map<string, CatalogCategorySlug>([
	["ai", "ai-agents"],
	["dev-tools", "developer-tools"],
	["hosting", "devops-and-cloud"],
]);

/**
 * The slug of a deal's category, from a slug or a name ("Developer Tools").
 * A category the directory does not have ("Food and drink") gets a slug too.
 */
export function dealCategorySlug(category: string): string {
	const words = categoryKey(category.replace(PLUS_OR_HASH_RE, " "));
	const slug = words.replaceAll(" ", "-");
	return OLD_DEAL_CATEGORY_SLUGS.get(slug) ?? (slug || category.trim());
}

/** The name of a directory category, or undefined for any other slug. */
export function catalogCategoryName(slug: string): CatalogCategory | undefined {
	return CATALOG_CATEGORIES.find((category) => category.slug === slug)?.name;
}

/**
 * Every way a stored deal can write this category: its slug, its name (the
 * scan once stored names) and the old slugs of the deals page.
 */
export function storedDealCategories(category: string): string[] {
	const slug = dealCategorySlug(category);
	const name = catalogCategoryName(slug);
	const old = [...OLD_DEAL_CATEGORY_SLUGS.keys()].filter(
		(key) => OLD_DEAL_CATEGORY_SLUGS.get(key) === slug
	);
	return [...new Set([slug, category, ...(name ? [name] : []), ...old])];
}

/**
 * Normalizes a list: taxonomy names in first-seen order (at most
 * `MAX_ENTRY_CATEGORIES`), plus the inputs that had no match.
 */
export function normalizeCategories(inputs: readonly string[]): {
	categories: CatalogCategory[];
	unmatched: string[];
} {
	const categories: CatalogCategory[] = [];
	const unmatched: string[] = [];
	for (const input of inputs) {
		const match = normalizeCategory(input);
		if (!match) {
			if (input.trim()) {
				unmatched.push(input.trim());
			}
			continue;
		}
		if (
			!categories.includes(match) &&
			categories.length < MAX_ENTRY_CATEGORIES
		) {
			categories.push(match);
		}
	}
	return { categories, unmatched };
}
