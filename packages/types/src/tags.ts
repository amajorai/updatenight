/**
 * The one form of a tag. Tags come from models, GitHub topics and forms, so
 * the same thing arrives as "AI Agents", "ai-agent" and "agents". Everything
 * that stores a tag, and every filter or page that is asked for one, goes
 * through this file, so all spellings end at the same tag.
 */

const AMPERSAND_RE = /&/g;
const TAG_INVALID_RE = /[^a-z0-9]+/g;
// One hyphen at each end is enough: TAG_INVALID_RE leaves no two in a row.
const TAG_EDGES_RE = /^-|-$/g;
const TAG_MAX_LENGTH = 40;

/** Names whose symbols carry the meaning; without this, C++ and C# are "c". */
const SYMBOL_NAMES: readonly (readonly [RegExp, string])[] = [
	[/(?<![a-z0-9])c\+\+/g, "cpp"],
	[/(?<![a-z0-9])c#/g, "csharp"],
	[/(?<![a-z0-9])f#/g, "fsharp"],
	[/(?<![a-z0-9])\.net(?![a-z0-9])/g, "dotnet"],
];

/** Lower-case kebab-case, or an empty string when nothing is left. */
export function toTag(value: string): string {
	let text = value.toLowerCase();
	for (const [symbol, name] of SYMBOL_NAMES) {
		text = text.replace(symbol, name);
	}
	return text
		.replace(AMPERSAND_RE, " and ")
		.replace(TAG_INVALID_RE, "-")
		.replace(TAG_EDGES_RE, "")
		.slice(0, TAG_MAX_LENGTH)
		.replace(TAG_EDGES_RE, "");
}

/**
 * Tags that were stored in more than one spelling. Any plural, singular or
 * hyphen variant of a tag in this list becomes the tag as written here. A
 * tag that is not in the list keeps its own spelling, so no rule can damage
 * a name such as "redis" or "kubernetes". Add a tag only when its variants
 * mean the same thing: "transformer" (the architecture) and "transformers"
 * (the library) are left out on purpose, and so are "polar" and "polars",
 * "http" and "https", "signal" and "signals", "relay" and "relays". The same
 * goes for every other pair the report of `normalize-tags` still names.
 */
const MAIN_TAGS = [
	"2d-games",
	"adapters",
	"agent-plugins",
	"agent-sdk",
	"agent-skills",
	"agent-workflows",
	"agent-workspaces",
	"agentic-loop",
	"agentic-workflows",
	"ai-agents",
	"ai-assistant",
	"ai-browsers",
	"ai-coding-agents",
	"ai-coworkers",
	"ai-models",
	"alpine-js",
	"animation",
	"annotations",
	"api",
	"architecture-diagrams",
	"aspnet",
	"aspnet-core",
	"at-protocol",
	"audit-logs",
	"authjs",
	"automation",
	"autonomous-agents",
	"avatars",
	"backgrounds",
	"badges",
	"benchmarks",
	"browser-agents",
	"browser-extensions",
	"browser-frames",
	"browser-games",
	"bubble-tea",
	"build-tools",
	"chatbots",
	"chrome-extension",
	"claude-skills",
	"cli-agents",
	"cloud-agents",
	"coding-agents",
	"coding-assistants",
	"coding-interviews",
	"colors",
	"component-library",
	"components",
	"core-ml",
	"courses",
	"crdt",
	"css-framework",
	"curated-list",
	"cursor-rules",
	"custom-domains",
	"custom-elements",
	"dall-e",
	"dashboard-templates",
	"dashboards",
	"data-breaches",
	"data-centers",
	"data-grid",
	"data-pipelines",
	"data-table",
	"databases",
	"dataflow",
	"datasets",
	"decision-models",
	"deployment",
	"design-skills",
	"design-system",
	"design-tools",
	"desktop-app",
	"devcontainers",
	"developer-tools",
	"diffusion-models",
	"directory",
	"e-commerce",
	"e-ink",
	"evaluation",
	"experiments",
	"filesystem",
	"fine-tuning",
	"flash-attention",
	"fonts",
	"frameworks",
	"frontend",
	"fsharp",
	"full-stack",
	"game-development",
	"game-engines",
	"gemma-3",
	"gemma-4",
	"generators",
	"git-worktrees",
	"github-actions",
	"gradients",
	"graphrag",
	"handoffs",
	"hugging-face",
	"icon-sets",
	"illustrations",
	"inpainting",
	"iso-27001",
	"jupyter-notebooks",
	"landing-page",
	"language-models",
	"layouts",
	"leaderboards",
	"live-chat",
	"llama-2",
	"llama-3",
	"llama-cpp",
	"llm",
	"llm-agents",
	"loaders",
	"logos",
	"mac-apps",
	"mcp-server",
	"memory-banks",
	"menu-bar",
	"menu-bar-app",
	"mesh-gradients",
	"micro-frontends",
	"micro-interactions",
	"migrations",
	"mobile-apps",
	"multi-agent",
	"multi-tenancy",
	"multimodal",
	"native-apps",
	"newsletter",
	"nextauth",
	"nextjs",
	"nodejs",
	"notebooklm-alternative",
	"notebooks",
	"on-premises",
	"onnx-runtime",
	"open-source",
	"open-source-models",
	"open-vsx",
	"open-weights",
	"openai",
	"openapi",
	"operating-systems",
	"package-managers",
	"paged-attention",
	"pdf-a",
	"personal-agents",
	"plugins",
	"podcasts",
	"postmortem",
	"pre-training",
	"presentations",
	"product-demos",
	"programming-languages",
	"prompts",
	"proxy",
	"pull-requests",
	"qr-code",
	"react-flow",
	"real-time",
	"real-time-collaboration",
	"reasoning-models",
	"reranking",
	"research-papers",
	"retries",
	"roadmaps",
	"safari-extension",
	"sandbox",
	"screenshots",
	"scroll-animations",
	"secrets-management",
	"serpapi",
	"shaders",
	"skills",
	"slash-commands",
	"small-language-models",
	"soc-2",
	"specification",
	"spreadsheets",
	"sprite-sheets",
	"sprites",
	"startups",
	"state-machines",
	"status-line",
	"structured-outputs",
	"subagents",
	"subscription",
	"surveys",
	"svelte-5",
	"svg-filters",
	"system-prompts",
	"tailwindcss",
	"telegram-bot",
	"templates",
	"themes",
	"three-js",
	"time-zones",
	"tunnels",
	"tutorials",
	"type-safe",
	"typefaces",
	"u2-net",
	"v8-isolates",
	"validators",
	"vector-database",
	"vector-stores",
	"vibe-coding",
	"video-calls",
	"virtual-machine",
	"vision-language-models",
	"vision-models",
	"voice-agents",
	"voice-over",
	"vscode",
	"vscode-extension",
	"vulnerabilities",
	"wearables",
	"web-agents",
	"web-api",
	"web-apps",
	"web-audio",
	"web-components",
	"web-extensions",
	"web-ui",
	"webhooks",
	"website-templates",
	"websites",
	"websockets",
	"widgets",
	"workflows",
	"workspaces",
	"world-models",
] as const;

/**
 * Other names of the same thing, each as `toTag` writes it. On Update Night
 * a bare "agents" always meant AI agents. Look-alikes that mean something
 * else stay apart: "security" and "ai-security", "coding" and "ai-coding",
 * "skills" and "agent-skills", "uikit" (Apple's) and "ui-kits".
 */
const ALIASES: Readonly<Record<string, string>> = {
	agent: "ai-agents",
	agents: "ai-agents",
	apis: "api",
	"apache-2": "apache-2-0",
	"artificial-intelligence": "ai",
	atproto: "at-protocol",
	benchmarking: "benchmarks",
	"c-plus-plus": "cpp",
	"c-sharp": "csharp",
	"command-line": "cli",
	"dev-tools": "developer-tools",
	e2ee: "end-to-end-encryption",
	evals: "evaluation",
	expressjs: "express",
	"foundation-model": "foundation-models",
	gamedev: "game-development",
	golang: "go",
	iac: "infrastructure-as-code",
	"large-language-model": "llm",
	"large-language-models": "llm",
	math: "mathematics",
	"model-context-protocol": "mcp",
	moe: "mixture-of-experts",
	node: "nodejs",
	p2p: "peer-to-peer",
	pentest: "penetration-testing",
	pentesting: "penetration-testing",
	postgres: "postgresql",
	radix: "radix-ui",
	"red-teaming": "red-team",
	"retrieval-augmented-generation": "rag",
	sandboxing: "sandbox",
	"self-hosting": "self-hosted",
	"server-rendering": "server-side-rendering",
	shadcn: "shadcn-ui",
	solidjs: "solid",
	ssg: "static-site-generator",
	ssr: "server-side-rendering",
	tailwind: "tailwindcss",
	tts: "text-to-speech",
	txt2img: "text-to-image",
	"ui-kit": "ui-kits",
	vlm: "vision-language-models",
	vuejs: "vue",
	wasm: "webassembly",
	"web-apis": "web-api",
};

/**
 * Words that are clear only in the news, where a story about "policy" is
 * about AI policy. On a tool the same word can mean access policy.
 */
const NEWS_ALIASES: Readonly<Record<string, string>> = {
	models: "ai-models",
	policy: "ai-policy",
	safety: "ai-safety",
};

const IES_RE = /(?<=[a-z]{2})ies$/;
const HISSED_ES_RE = /(?<=x|ch|sh|ss)es$/;
// Not a plural: "js", as in "nodejs", and words such as "css", "redis".
const PLURAL_S_RE = /(?<=[a-z0-9]{2}[^sijua])s$/;

function singular(word: string): string {
	if (IES_RE.test(word)) {
		return word.replace(IES_RE, "y");
	}
	return HISSED_ES_RE.test(word)
		? word.replace(HISSED_ES_RE, "")
		: word.replace(PLURAL_S_RE, "");
}

/**
 * What the spellings of one tag have in common: every word singular, no
 * hyphens. Only for comparing. Two different tags with one key look alike.
 */
export function tagKey(tag: string): string {
	return tag.split("-").map(singular).join("");
}

const MAIN_BY_KEY = new Map<string, string>(
	MAIN_TAGS.map((tag) => [tagKey(tag), tag])
);

/**
 * The main form of a tag, or an empty string when nothing is left of it.
 * The main form of a main form is itself, so it is safe to apply twice.
 */
export function canonicalTag(value: string): string {
	const tag = toTag(value);
	if (Object.hasOwn(ALIASES, tag)) {
		return ALIASES[tag] as string;
	}
	return MAIN_BY_KEY.get(tagKey(tag)) ?? tag;
}

/** One word more or less: "agents" and "agent", "category" and "categories". */
function wordForms(tag: string): string[] {
	const one = singular(tag);
	const forms = [tag, one, `${one}s`, `${one}es`];
	return one.endsWith("y") ? [...forms, `${one.slice(0, -1)}ies`] : forms;
}

/**
 * The spellings of a tag that people write, all lower-case: itself, its
 * other names, one and many, with spaces or as one word. For a search where
 * the words were stored as typed, such as the tags of a post; what it finds
 * is checked again with `canonicalTag`.
 */
export function tagSpellings(tag: string): string[] {
	const names = [
		tag,
		...Object.keys(ALIASES).filter((name) => ALIASES[name] === tag),
	];
	const spellings = names
		.flatMap(wordForms)
		.flatMap((name) => [
			name,
			name.replaceAll("-", " "),
			name.replaceAll("-", ""),
			name.replaceAll("-", "_"),
		]);
	return [...new Set(spellings)].filter(
		(spelling) => canonicalTag(spelling) === tag
	);
}

/** The main form of a news topic: a tag, with the words of the news on top. */
export function canonicalNewsTopic(value: string): string {
	const tag = canonicalTag(value);
	return Object.hasOwn(NEWS_ALIASES, tag) ? (NEWS_ALIASES[tag] as string) : tag;
}

function unique(
	inputs: readonly string[],
	canonical: (value: string) => string,
	max: number
): string[] {
	const tags = new Set(inputs.map(canonical).filter(Boolean));
	return [...tags].slice(0, max);
}

/** The most tags a model gives one entry. */
export const MAX_ENTRY_TAGS = 8;

/** Main forms without repeats, at most `max` of them, in the order given. */
export function normalizeTags(
	inputs: readonly string[],
	max: number = MAX_ENTRY_TAGS
): string[] {
	return unique(inputs, canonicalTag, max);
}

/** `normalizeTags` for the topics of a news story; keeps all of them. */
export function normalizeNewsTopics(inputs: readonly string[]): string[] {
	return unique(inputs, canonicalNewsTopic, Number.POSITIVE_INFINITY);
}

/** The page of a tag: the things on the site that carry it. */
export function tagPath(tag: string): string {
	return `/tags/${encodeURIComponent(tag)}`;
}
