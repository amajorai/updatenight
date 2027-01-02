import { canonicalTag, tagKey } from "./tags.ts";

/**
 * When two entries are close enough to be alternatives to each other. A
 * shared category says little ("Developer Tools" holds most of the catalog),
 * so this looks at the tags that say what a thing does, and at whether the
 * entries say the same of themselves in their name and tagline.
 */

/**
 * Tags that say how a thing is made, where it runs or what it works with, and
 * words that fit half the catalog. Sharing one of them makes nobody an
 * alternative.
 */
const GENERIC_TAGS = `
	accessibility agent agent-skill agents ai ai-agent ai-agents ai-coding
	ai-sdk ai-tools android angular anthropic anthropic-api apache-2 apache-2-0
	api apple-silicon arm64 assistant astro asyncio audio audio-processing
	automation aws backend bash benchmark benchmarks biome bring-your-own-key
	browser browser-extension bun byok c c-plus-plus chat chatgpt chrome
	chrome-extension ci claude claude-code claude-skill cli cli-tool client
	cloud cloudflare cloudflare-workers code-generation codex codex-cli
	collaboration commercial community compiler component configuration
	configuration-management copilot copy-paste cpp cross-platform csharp css
	css-variables cuda cursor custom-themes customizable dark-mode dark-theme
	dart dashboard deepseek demo deno dependency-free desktop desktop-app
	developer-experience developer-tools devops devtools discord django docker
	docker-compose dotnet drag-and-drop drizzle drizzle-orm education electron
	elixir email embedded encryption end-to-end-encryption engine esbuild eslint
	example examples express fastapi ffmpeg file-system flask flutter framework
	free freemium freeware frontend full-stack fullstack game gemini gemini-cli
	git github github-actions github-copilot gitlab go golang google gpt gpu
	gradio graphql groq gui helm homebrew hono html html5 http hugging-face
	huggingface human-in-the-loop inference infrastructure integration
	integrations ios java javascript jest jetpack-compose js json
	jupyter-notebook keyboard-first keyboard-shortcut kotlin kubernetes
	langchain langgraph laravel library lightweight linux llama llama-cpp llm
	llms local local-ai local-first low-code lua mac macos markdown mcp
	mcp-server mcp-servers memory menu-bar menu-bar-app metal middleware
	mit-license mixed mobile mobile-app model-context-protocol mongodb monorepo
	multi-model multi-platform multilingual multimodal music mysql nextjs
	no-code no-dependencies no-signup node nodejs notifications notion npm
	npm-package npx nuget nuxt oauth observability-tool obsidian offline
	offline-first ollama on-device open-models open-source open-weight
	open-weights open-weights-model openai openai-api openai-codex
	openai-compatible openclaw opencode openrouter opensource oxlint pdf
	performance performance-optimization php platform playwright plugin
	plugin-system plugins pnpm postgres postgresql prisma privacy privacy-first
	productivity pwa pydantic python python-sdk pytorch qwen radix-ui rails
	raspberry-pi react react-19 react-native real-time real-time-collaboration
	realtime redis research responsive rest-api rolldown rollup routing ruby
	rust rust-crate saas scala sdk search security self-hosted self-hosting
	server shadcn shadcn-ui shell showcase single-binary skill slack solidjs
	spec spring-boot sqlite sse-streaming standalone-binary starter status-bar
	streaming streamlit stripe subscription supabase svelte svelte-5 sveltekit
	svg swift swift-package swiftui system-tray tailwind tailwindcss tauri
	telegram template terminal themes theming toolkit transformer trpc tui
	turborepo tutorial type-safe type-safety typescript typescript-sdk usage uv
	vercel vercel-ai-sdk video vite vitest vllm vs-code vscode vscode-extension
	vue vue-3 vulkan wasm web web-app web-standards web-ui webassembly webhook
	webhooks webpack websockets whatsapp windows winget workflow x86 yaml
	zero-dependency zig zod
`;

const SPACE_RE = /\s+/;
const WORD_BREAK_RE = /[^a-z0-9]+/;
const WORD_CHARACTER_RE = /[a-z0-9]/;
const NOT_A_WORD_RE = /[^a-z0-9]/g;
const ENDING_RE = /(?:ing|ers|er|ed|es|s)$/;
const LIST_RE =
	/\bcurated\b|\b(?:list|collection|directory) of\b|^awesome\b|\bcheat ?sheets?\b|\bcourse\b|\btutorials?\b|\bguide\b/i;
const LIST_TAGS = new Set(["awesome-list", "curated-list"]);

/** A word keeps at least this many letters when its ending is dropped. */
const STEM_MIN = 4;
/** A tag as short as "ide" or "crm" is not looked for inside a name. */
const IN_NAME_MIN = 6;
/** A tag of this many words, such as text-to-speech, leaves little doubt. */
const EXACT_TAG_WORDS = 3;
/** So many tags in common, one of them telling, make two entries close. */
const MANY_SHARED_TAGS = 3;

const GENERIC_KEYS = new Set(
	GENERIC_TAGS.trim()
		.split(SPACE_RE)
		.map((tag) => tagKey(canonicalTag(tag)))
);

/** The fields closeness is read from. Any of them may be missing. */
export interface MatchSource {
	name?: string | null;
	tagline?: string | null;
	tags?: readonly string[] | null;
}

export interface MatchFacts {
	/** Key of every tag. */
	keys: Set<string>;
	/** A reading list or a course, not a thing to use. */
	list: boolean;
	name: string;
	/** Keys of the telling tags the entry says of itself. */
	said: Set<string>;
	/** The telling tags: key to the tag as it is written. */
	telling: Map<string, string>;
}

/** "tracks", "tracking" and "tracker" all become "track". */
function stem(word: string): string {
	if (word.endsWith("ss")) {
		return word;
	}
	const short = word.replace(ENDING_RE, "");
	return short.length >= STEM_MIN ? short : word;
}

/** Whether an entry is a list of links or a course, by its tags or tagline. */
export function isReadingList(entry: MatchSource): boolean {
	return (
		(entry.tags ?? []).some(
			(tag) => typeof tag === "string" && LIST_TAGS.has(canonicalTag(tag))
		) || LIST_RE.test(entry.tagline ?? "")
	);
}

/** What one entry brings to a comparison. Read it once per entry. */
export function matchFacts(entry: MatchSource): MatchFacts {
	const name = (entry.name ?? "").toLowerCase().trim();
	const words = new Set(
		`${name} ${entry.tagline ?? ""}`
			.toLowerCase()
			.split(WORD_BREAK_RE)
			.map(stem)
	);
	const inName = name.replace(NOT_A_WORD_RE, "");
	const keys = new Set<string>();
	const telling = new Map<string, string>();
	const said = new Set<string>();
	for (const raw of entry.tags ?? []) {
		const tag = typeof raw === "string" ? canonicalTag(raw) : "";
		if (!tag) {
			continue;
		}
		const key = tagKey(tag);
		keys.add(key);
		if (GENERIC_KEYS.has(key)) {
			continue;
		}
		telling.set(key, tag);
		const parts = tag.split("-");
		if (
			parts.every((part) => words.has(stem(part))) ||
			(tag.length >= IN_NAME_MIN &&
				parts.every((part) => inName.includes(part)))
		) {
			said.add(key);
		}
	}
	return { keys, list: isReadingList(entry), name, said, telling };
}

/** "Unsloth" and "Unsloth Studio": one product line, or one thing twice. */
function sameFamily(a: string, b: string): boolean {
	const [short, long] = a.length <= b.length ? [a, b] : [b, a];
	return (
		short.length > 0 &&
		long.startsWith(short) &&
		!WORD_CHARACTER_RE.test(long.charAt(short.length))
	);
}

export interface Closeness {
	/** Every tag in common, generic ones too. */
	common: number;
	/** How strongly they match: telling tags, twice when both say them. */
	score: number;
	/** The telling tags in common, as the first entry writes them. */
	shared: string[];
}

/**
 * How close two entries are, or null when they are not alternatives. They are
 * close with two telling tags in common, or with one that both say of
 * themselves, or with one that one of them says when it is an exact tag
 * ("spec-driven-development") or they have three tags in common. A reading
 * list is never an alternative to a tool, nor is a product to its own line.
 */
export function closeness(a: MatchFacts, b: MatchFacts): Closeness | null {
	if (a.list !== b.list || sameFamily(a.name, b.name)) {
		return null;
	}
	const keys = [...a.telling.keys()].filter((key) => b.telling.has(key));
	if (keys.length === 0) {
		return null;
	}
	const common = [...a.keys].filter((key) => b.keys.has(key)).length;
	const both = keys.filter((key) => a.said.has(key) && b.said.has(key)).length;
	const shared = keys.map((key) => a.telling.get(key) as string);
	const close =
		keys.length > 1 ||
		both > 0 ||
		keys.some(
			(key, index) =>
				(a.said.has(key) || b.said.has(key)) &&
				(common >= MANY_SHARED_TAGS ||
					(shared[index] as string).split("-").length >= EXACT_TAG_WORDS)
		);
	return close ? { common, score: keys.length + both, shared } : null;
}
