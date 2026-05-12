import { connectMongo } from "./index.ts";
import { Entry } from "./models/entry.model.ts";

const entries = [
	{
		kind: "tool",
		slug: "langchain",
		name: "LangChain",
		tagline:
			"A framework for building applications that chain together language model calls and tools.",
		description:
			"LangChain provides abstractions for composing LLMs with memory, tools, and retrieval. It supports Python and JavaScript and works with most major model providers.",
		homepageUrl: "https://langchain.com?ref=updatenight",
		repoUrl: "https://github.com/langchain-ai/langchain",
		docsUrl: "https://docs.langchain.com",
		categories: ["agent-framework", "llm"],
		tags: ["python", "typescript", "agents", "rag"],
		pricing: "open-source",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "llamaindex",
		name: "LlamaIndex",
		tagline:
			"A data framework for connecting custom data sources to large language models.",
		description:
			"LlamaIndex structures and indexes your data so LLMs can query it accurately. It excels at retrieval-augmented generation pipelines across documents, databases, and APIs.",
		homepageUrl: "https://llamaindex.ai?ref=updatenight",
		repoUrl: "https://github.com/run-llama/llama_index",
		docsUrl: "https://docs.llamaindex.ai",
		categories: ["rag", "llm"],
		tags: ["python", "typescript", "retrieval", "indexing"],
		pricing: "open-source",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "vercel-ai-sdk",
		name: "Vercel AI SDK",
		tagline:
			"A TypeScript toolkit for building streaming AI interfaces in web applications.",
		description:
			"The Vercel AI SDK provides React hooks, server utilities, and provider abstractions for adding LLM-powered features to Next.js and other frameworks. Supports streaming, tool calls, and structured output.",
		homepageUrl: "https://sdk.vercel.ai?ref=updatenight",
		repoUrl: "https://github.com/vercel/ai",
		docsUrl: "https://sdk.vercel.ai/docs",
		categories: ["sdk", "typescript"],
		tags: ["typescript", "nextjs", "streaming", "react"],
		pricing: "open-source",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "anthropic-claude-api",
		name: "Anthropic Claude API",
		tagline:
			"An API for accessing Claude, Anthropic's family of large language models.",
		description:
			"The Anthropic API gives developers access to Claude models for text generation, tool use, vision, and long-context tasks. Supports prompt caching and a generous context window.",
		homepageUrl: "https://anthropic.com?ref=updatenight",
		docsUrl: "https://docs.anthropic.com",
		categories: ["llm"],
		tags: ["api", "claude", "tool-use", "vision"],
		pricing: "paid",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "openai-api",
		name: "OpenAI API",
		tagline:
			"An API for accessing GPT models, embeddings, image generation, and speech tools.",
		description:
			"OpenAI's API covers text completion, chat, embeddings, image generation with DALL-E, and speech-to-text. It is the most widely integrated LLM API in production.",
		homepageUrl: "https://openai.com?ref=updatenight",
		docsUrl: "https://platform.openai.com/docs",
		categories: ["llm"],
		tags: ["api", "gpt", "embeddings", "speech"],
		pricing: "paid",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "chroma",
		name: "Chroma",
		tagline:
			"An open-source vector database built for storing and querying embeddings.",
		description:
			"Chroma runs locally or in the cloud and makes it easy to persist, filter, and retrieve embeddings. It integrates natively with LangChain and LlamaIndex.",
		homepageUrl: "https://trychroma.com?ref=updatenight",
		repoUrl: "https://github.com/chroma-core/chroma",
		docsUrl: "https://docs.trychroma.com",
		categories: ["vector-db"],
		tags: ["python", "embeddings", "local", "open-source"],
		pricing: "open-source",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "qdrant",
		name: "Qdrant",
		tagline:
			"A vector database and search engine optimized for high-performance similarity search.",
		description:
			"Qdrant stores vector embeddings alongside structured payload data, enabling filtered nearest-neighbor search at scale. It supports Rust-native performance with a REST and gRPC API.",
		homepageUrl: "https://qdrant.tech?ref=updatenight",
		repoUrl: "https://github.com/qdrant/qdrant",
		docsUrl: "https://qdrant.tech/documentation",
		categories: ["vector-db"],
		tags: ["rust", "embeddings", "search", "cloud"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "weaviate",
		name: "Weaviate",
		tagline:
			"An open-source vector database that combines vector search with graph-like data structures.",
		description:
			"Weaviate lets you store objects alongside their vector representations and query them by meaning. It supports multi-tenancy, hybrid search, and built-in vectorization modules.",
		homepageUrl: "https://weaviate.io?ref=updatenight",
		repoUrl: "https://github.com/weaviate/weaviate",
		docsUrl: "https://weaviate.io/developers/weaviate",
		categories: ["vector-db"],
		tags: ["go", "embeddings", "hybrid-search", "graph"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "composio",
		name: "Composio",
		tagline:
			"A platform that gives AI agents authenticated access to over 250 external tools and APIs.",
		description:
			"Composio handles OAuth, credential storage, and action execution so your agents can interact with GitHub, Slack, Notion, and many other services without custom integration code.",
		homepageUrl: "https://composio.dev?ref=updatenight",
		repoUrl: "https://github.com/ComposioHQ/composio",
		docsUrl: "https://docs.composio.dev",
		categories: ["agent-framework"],
		tags: ["typescript", "python", "tools", "oauth"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "crewai",
		name: "CrewAI",
		tagline:
			"A Python framework for orchestrating multiple collaborative AI agents as a crew.",
		description:
			"CrewAI defines agents with roles and goals, then wires them into sequential or parallel workflows. It is designed for multi-agent tasks like research, writing, and data analysis.",
		homepageUrl: "https://crewai.com?ref=updatenight",
		repoUrl: "https://github.com/crewAIInc/crewAI",
		docsUrl: "https://docs.crewai.com",
		categories: ["agent-framework", "python"],
		tags: ["python", "multi-agent", "orchestration"],
		pricing: "open-source",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "autogen",
		name: "AutoGen",
		tagline:
			"A Microsoft framework for building multi-agent systems where agents communicate to solve tasks.",
		description:
			"AutoGen enables groups of LLM-backed agents to collaborate through structured conversation. It supports human-in-the-loop workflows and integrates with popular model providers.",
		homepageUrl: "https://microsoft.github.io/autogen?ref=updatenight",
		repoUrl: "https://github.com/microsoft/autogen",
		docsUrl: "https://microsoft.github.io/autogen/docs/Getting-Started",
		categories: ["agent-framework"],
		tags: ["python", "multi-agent", "microsoft", "conversations"],
		pricing: "open-source",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "mastra",
		name: "Mastra",
		tagline:
			"A TypeScript agent framework for building LLM workflows, tools, and memory pipelines.",
		description:
			"Mastra is a batteries-included TypeScript framework with built-in support for agent memory, tool calling, RAG, and workflow orchestration. It is designed for production Node.js services.",
		homepageUrl: "https://mastra.ai?ref=updatenight",
		repoUrl: "https://github.com/mastra-ai/mastra",
		docsUrl: "https://mastra.ai/docs",
		categories: ["agent-framework", "typescript"],
		tags: ["typescript", "nodejs", "memory", "workflows"],
		pricing: "open-source",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "mem0",
		name: "Mem0",
		tagline:
			"A memory layer that gives AI agents persistent, personalized memory across conversations.",
		description:
			"Mem0 extracts and stores relevant facts from conversations, then surfaces them in future sessions so agents can remember users and context over time.",
		homepageUrl: "https://mem0.ai?ref=updatenight",
		repoUrl: "https://github.com/mem0ai/mem0",
		docsUrl: "https://docs.mem0.ai",
		categories: ["sdk"],
		tags: ["python", "memory", "personalization", "agents"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "browserbase",
		name: "BrowserBase",
		tagline:
			"A cloud platform for running headless browsers at scale for web automation and scraping.",
		description:
			"BrowserBase provides managed Chromium instances with built-in proxies, session replay, and stealth capabilities. It is designed for agentic web browsing tasks.",
		homepageUrl: "https://browserbase.com?ref=updatenight",
		docsUrl: "https://docs.browserbase.com",
		categories: ["deployment"],
		tags: ["browser", "automation", "scraping", "cloud"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "firecrawl",
		name: "Firecrawl",
		tagline:
			"A web scraping API that converts any URL into clean markdown for LLM consumption.",
		description:
			"Firecrawl crawls websites, handles JavaScript rendering, and returns structured markdown or JSON. It is built for feeding web content into RAG pipelines and AI agents.",
		homepageUrl: "https://firecrawl.dev?ref=updatenight",
		repoUrl: "https://github.com/mendableai/firecrawl",
		docsUrl: "https://docs.firecrawl.dev",
		categories: ["data"],
		tags: ["scraping", "markdown", "rag", "crawling"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "tavily",
		name: "Tavily",
		tagline:
			"A search API built specifically to return concise, accurate results for LLM agents.",
		description:
			"Tavily runs searches and returns cleaned, summarized results that are ready to pass directly into an LLM context. It is optimized for low latency in agentic workflows.",
		homepageUrl: "https://tavily.com?ref=updatenight",
		docsUrl: "https://docs.tavily.com",
		categories: ["search"],
		tags: ["search", "rag", "agents", "api"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "e2b",
		name: "E2B",
		tagline:
			"A cloud sandbox that lets AI agents execute code safely in isolated environments.",
		description:
			"E2B spins up fast, ephemeral sandboxes where agents can run Python, install packages, and interact with the filesystem. It handles security and isolation so you don't have to.",
		homepageUrl: "https://e2b.dev?ref=updatenight",
		repoUrl: "https://github.com/e2b-dev/e2b",
		docsUrl: "https://e2b.dev/docs",
		categories: ["code-gen"],
		tags: ["sandboxes", "code-execution", "python", "agents"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "cursor",
		name: "Cursor",
		tagline:
			"A code editor built on VS Code with an LLM that can edit, explain, and generate code inline.",
		description:
			"Cursor embeds a chat interface and inline code generation directly in the editor. It understands your whole codebase and supports multi-file edits from a single prompt.",
		homepageUrl: "https://cursor.com?ref=updatenight",
		docsUrl: "https://docs.cursor.com",
		categories: ["code-gen"],
		tags: ["editor", "vscode", "copilot", "typescript"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "windsurf",
		name: "Windsurf",
		tagline:
			"A code editor from Codeium with an agentic assistant that keeps context across your whole project.",
		description:
			"Windsurf is a VS Code fork with Codeium's Cascade agent built in. It tracks your editing history and can run multi-step tasks like refactoring or debugging across files.",
		homepageUrl: "https://windsurf.com?ref=updatenight",
		docsUrl: "https://docs.windsurf.com",
		categories: ["code-gen"],
		tags: ["editor", "vscode", "agents", "codeium"],
		pricing: "freemium",
		status: "published",
		source: { kind: "manual" },
	},
	{
		kind: "tool",
		slug: "continue-dev",
		name: "Continue.dev",
		tagline:
			"An open-source VS Code and JetBrains extension that adds a customizable LLM coding assistant.",
		description:
			"Continue lets you wire up any local or hosted model to get autocomplete, chat, and slash commands directly in your IDE. All configuration is code, so teams can share setups.",
		homepageUrl: "https://continue.dev?ref=updatenight",
		repoUrl: "https://github.com/continuedev/continue",
		docsUrl: "https://docs.continue.dev",
		categories: ["code-gen"],
		tags: ["vscode", "jetbrains", "open-source", "local-models"],
		pricing: "open-source",
		status: "published",
		source: { kind: "manual" },
	},
];

export async function seed(): Promise<void> {
	await connectMongo();
	try {
		const result = await Entry.insertMany(entries, { ordered: false });
		console.log(`Inserted ${result.length} entries.`);
	} catch (error: unknown) {
		const mongoError = error as {
			code?: number;
			result?: { insertedCount?: number };
		};
		if (mongoError.code === 11_000) {
			const count = mongoError.result?.insertedCount ?? 0;
			console.log(`Inserted ${count} entries (duplicates skipped).`);
		} else {
			throw error;
		}
	}
}

if (process.argv[1] === import.meta.filename) {
	seed()
		.then(() => process.exit(0))
		.catch(console.error);
}
