import { describe, expect, test } from "bun:test";
import {
	canonicalNewsTopic,
	canonicalTag,
	normalizeNewsTopics,
	normalizeTags,
	tagKey,
	tagPath,
	tagSpellings,
	toTag,
} from "./tags.ts";

describe("toTag", () => {
	test("is lower-case kebab-case without loose hyphens", () => {
		expect(toTag("Claude Code")).toBe("claude-code");
		expect(toTag("  --Q&A! ")).toBe("q-and-a");
		expect(toTag("!!!")).toBe("");
		// Cut at 40 characters, never on a hyphen.
		expect(toTag(`${"a".repeat(39)} b`)).toBe("a".repeat(39));
	});

	test("keeps languages apart that differ only in their symbols", () => {
		expect(toTag("C")).toBe("c");
		expect(toTag("  C++ / Rust ")).toBe("cpp-rust");
		expect(toTag("C#")).toBe("csharp");
		expect(toTag("F#")).toBe("fsharp");
		expect(toTag(".NET")).toBe("dotnet");
	});
});

describe("canonicalTag", () => {
	test.each([
		["ai-agents", ["AI Agents", "ai agent", "agents", "Agent", "AI-Agents"]],
		["agent-skills", ["agent skill", "Agent Skills"]],
		["mcp", ["MCP", "Model Context Protocol"]],
		["llm", ["LLMs", "large language models"]],
		["tailwindcss", ["Tailwind CSS", "tailwind", "tailwind-css"]],
		["nodejs", ["Node.js", "node", "node-js"]],
		["nextjs", ["Next.js", "NextJS"]],
		["vscode", ["VS Code", "vs-code"]],
		["cpp", ["C++", "c-plus-plus"]],
		["csharp", ["C#", "c-sharp"]],
		["go", ["golang"]],
		["postgresql", ["Postgres"]],
		["api", ["APIs"]],
		["hugging-face", ["HuggingFace"]],
		["component-library", ["component library", "component-libraries"]],
		["chatbots", ["chatbot", "Chatbots"]],
		["fine-tuning", ["finetuning", "Fine tuning"]],
		["filesystem", ["file-system", "filesystems"]],
		["qr-code", ["qrcode", "QR codes"]],
		["skills", ["skill"]],
		["openai", ["Open AI", "open-ai"]],
		["open-source", ["opensource", "Open Source"]],
		["fsharp", ["F#", "f-sharp"]],
		["llama-3", ["llama3", "Llama 3"]],
		["databases", ["database"]],
		["vulnerabilities", ["vulnerability"]],
		["vision-language-models", ["VLM", "vision language model"]],
	])("%s is the main form of all its spellings", (main, spellings) => {
		for (const spelling of [main, ...spellings]) {
			expect(canonicalTag(spelling)).toBe(main);
		}
	});

	test("tags with another meaning stay apart", () => {
		for (const tag of [
			"agent-safety",
			"ai-coding",
			"ai-security",
			"c",
			"coding",
			"cybersecurity",
			"foundation-models",
			"foundationmodels",
			"gpt",
			"gpts",
			"harness",
			"http",
			"https",
			"java",
			"javascript",
			"multi-agent",
			"offline",
			"offline-first",
			"polar",
			"polars",
			"security",
			"signal",
			"skills",
			"transformer",
			"transformers",
			"ui-kits",
			"uikit",
		]) {
			expect(canonicalTag(tag)).toBe(tag);
		}
	});

	test("an unknown tag keeps its spelling, also when it ends in s", () => {
		for (const tag of ["redis", "kubernetes", "css", "canvas", "devops"]) {
			expect(canonicalTag(tag)).toBe(tag);
		}
		// Words every object has are ordinary tags.
		expect(canonicalTag("constructor")).toBe("constructor");
	});

	test("is safe to apply twice", () => {
		for (const tag of [
			"agents",
			"apis",
			"benchmarking",
			"datacenter",
			"foundation-model",
			"llms",
			"pentest",
			"policy",
			"retry",
			"ui-kit",
			"wasm",
			"web-apis",
		]) {
			expect(canonicalTag(canonicalTag(tag))).toBe(canonicalTag(tag));
			expect(canonicalNewsTopic(canonicalNewsTopic(tag))).toBe(
				canonicalNewsTopic(tag)
			);
		}
	});
});

test("policy, safety and models are about AI in the news only", () => {
	expect(canonicalNewsTopic("Policy")).toBe("ai-policy");
	expect(canonicalNewsTopic("AI policy")).toBe("ai-policy");
	expect(canonicalNewsTopic("safety")).toBe("ai-safety");
	expect(canonicalNewsTopic("models")).toBe("ai-models");
	expect(canonicalNewsTopic("agents")).toBe("ai-agents");
	expect(canonicalTag("policy")).toBe("policy");
	expect(canonicalTag("safety")).toBe("safety");
});

test("lists hold every main form once, in the order given", () => {
	expect(normalizeTags(["Rust", "agents", "AI agents", "!!", "rust"])).toEqual([
		"rust",
		"ai-agents",
	]);
	const many = ["A", "a", "B c", "d", "e", "f", "g", "h", "i", "j"];
	expect(normalizeTags(many)).toEqual([
		"a",
		"b-c",
		"d",
		"e",
		"f",
		"g",
		"h",
		"i",
	]);
	expect(normalizeTags(many, 2)).toEqual(["a", "b-c"]);
	expect(normalizeNewsTopics(["policy", "AI Policy", "openai"])).toEqual([
		"ai-policy",
		"openai",
	]);
});

test("tagKey joins spellings that look alike", () => {
	expect(tagKey("status-lines")).toBe(tagKey("statusline"));
	expect(tagKey("libraries")).toBe(tagKey("library"));
	expect(tagKey("java")).not.toBe(tagKey("javascript"));
});

test("tagSpellings lists what people write for a tag, and nothing else", () => {
	const spellings = tagSpellings("ai-agents");
	for (const spelling of ["ai-agents", "ai agents", "aiagent", "agents"]) {
		expect(spellings).toContain(spelling);
	}
	expect(spellings.every((one) => canonicalTag(one) === "ai-agents")).toBe(
		true
	);
	expect(tagSpellings("redis")).toEqual(["redis"]);
});

test("a tag has its own short address", () => {
	expect(tagPath("ai-agents")).toBe("/tags/ai-agents");
});
