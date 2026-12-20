import { describe, expect, test } from "bun:test";
import { type OutletRef, outletOf } from "./outlet-key.ts";
import {
	cleanOutletName,
	compactFitsLabel,
	compactName,
	fallbackOutletName,
	nameFitsHandle,
	nameFitsHost,
	nameKey,
	outletName,
	outletSlug,
	outletSlugCandidates,
} from "./outlet-name.ts";

function ref(url: string): OutletRef {
	const found = outletOf(url);
	if (!found) {
		throw new Error(`no outlet for ${url}`);
	}
	return found;
}

describe("cleanOutletName", () => {
	test("drops the platform, the handle and what the source cites", () => {
		expect(cleanOutletName("Hassan (@nutlope) on X")).toBe("Hassan");
		expect(cleanOutletName("CNA (citing Bloomberg News)")).toBe("CNA");
		expect(cleanOutletName("Edwin Wee Arbus on LinkedIn")).toBe(
			"Edwin Wee Arbus"
		);
		expect(cleanOutletName("NVIDIA on Hugging Face")).toBe("NVIDIA");
		expect(cleanOutletName("TechCrunch via Yahoo")).toBe("TechCrunch");
	});

	test("folds spaces and keeps a plain name as it is", () => {
		expect(cleanOutletName("  The   Verge ")).toBe("The Verge");
		expect(cleanOutletName("Simon Willison")).toBe("Simon Willison");
		expect(cleanOutletName("")).toBe("");
	});

	test("cuts at the first via, even when a name repeats it", () => {
		expect(cleanOutletName("Wired VIA Yahoo via MSN")).toBe("Wired");
		expect(cleanOutletName(`Wire${" via x".repeat(50_000)}`)).toBe("Wire");
	});

	test("caps a long name at 100 characters", () => {
		expect(cleanOutletName("a".repeat(150))).toHaveLength(100);
	});
});

describe("outletName", () => {
	test("on a platform, a line that only names the platform or a repository gives the handle", () => {
		const cline = ref("https://github.com/cline/cline/releases/tag/v3");
		expect(outletName(cline, "GitHub (cline/cline)")).toBe("cline");
		expect(outletName(cline, "cline/cline (GitHub)")).toBe("cline");
		expect(outletName(cline, "Cline")).toBe("Cline");
		const gist = ref("https://gist.github.com/R44VC0RP/abc");
		expect(outletName(gist, "GitHub Gist")).toBe("R44VC0RP");
		const hf = ref("https://huggingface.co/blog/LLMhacker/deepsite");
		expect(outletName(hf, "Hugging Face Blog (LLMhacker)")).toBe("LLMhacker");
		expect(outletName(ref("https://x.com/nutlope/status/1"), "")).toBe(
			"@nutlope"
		);
	});

	test("a site keeps the name its stories give, even its platform's", () => {
		expect(
			outletName(ref("https://huggingface.co/blog/smolervlm"), "Hugging Face")
		).toBe("Hugging Face");
		expect(outletName(ref("https://techcrunch.com/a"), "")).toBe(
			"techcrunch.com"
		);
		expect(outletName(ref("https://github.blog/x"), "GitHub")).toBe("GitHub");
	});

	test("a site called by a platform's name it is not goes by its host", () => {
		expect(outletName(ref("https://redis.io/blog/x"), "GitHub")).toBe(
			"redis.io"
		);
		expect(outletName(ref("https://example.com/a"), "YouTube")).toBe(
			"example.com"
		);
	});

	test("fallbackOutletName", () => {
		expect(fallbackOutletName(ref("https://x.com/OpenAI/status/1"))).toBe(
			"@OpenAI"
		);
		expect(fallbackOutletName(ref("https://reddit.com/r/LocalLLaMA"))).toBe(
			"r/LocalLLaMA"
		);
		expect(fallbackOutletName(ref("https://blog.google/x"))).toBe(
			"blog.google"
		);
	});
});

describe("nameKey and nameFitsHost", () => {
	test("nameKey folds case, spaces and marks", () => {
		expect(nameKey("  Mistral   AI ")).toBe("mistral ai");
		expect(nameKey("Simon Willison's Weblog")).toBe("simon willison s weblog");
	});

	test("a word, the whole name, its initials or a little longer label fits", () => {
		expect(nameFitsHost("Mistral AI", "mistral.ai")).toBe(true);
		expect(nameFitsHost("Prime Intellect", "primeintellect.ai")).toBe(true);
		expect(nameFitsHost("Black Forest Labs", "bfl.ai")).toBe(true);
		expect(nameFitsHost("Google", "blog.google")).toBe(true);
		expect(nameFitsHost("Qwen", "qwenlm.github.io")).toBe(true);
		expect(nameFitsHost("MiniMax", "minimaxi.com")).toBe(true);
	});

	test("a dash in a host is a space in the name", () => {
		expect(nameFitsHost("Kibo UI", "kibo-ui.com")).toBe(true);
		expect(nameFitsHost("Business Insider", "business-insider.com")).toBe(true);
		expect(nameFitsHost("Kibo", "kibo-ui-kit.com")).toBe(false);
	});

	test("an unrelated, short or generic name does not", () => {
		expect(nameFitsHost("GitHub", "redis.io")).toBe(false);
		expect(nameFitsHost("Forbes", "context.ai")).toBe(false);
		expect(nameFitsHost("Meta", "metabase.com")).toBe(false);
		expect(nameFitsHost("X", "x.ai")).toBe(false);
		expect(nameFitsHost("Blog", "blog.example.com")).toBe(false);
		expect(nameFitsHost("The News", "news.example.com")).toBe(false);
	});
});

describe("compactFitsLabel and nameFitsHandle", () => {
	test("a name run together fits its label, or a label a little longer", () => {
		expect(compactFitsLabel(compactName("Kibo UI"), "kiboui")).toBe(true);
		expect(compactFitsLabel("qwen", "qwenlm")).toBe(true);
		expect(compactFitsLabel("aws", "aws")).toBe(true);
		expect(compactFitsLabel("kibo", "kibouikit")).toBe(false);
		expect(compactFitsLabel("ai", "ai")).toBe(false);
		expect(compactFitsLabel("ruv", "ruvn")).toBe(false);
	});

	test("an account's own name fits its handle", () => {
		expect(nameFitsHandle("Astro", "withastro")).toBe(true);
		expect(nameFitsHandle("LlamaIndex", "run-llama")).toBe(true);
		expect(nameFitsHandle("rUv", "ruvnet")).toBe(true);
		expect(nameFitsHandle("Kuber Mehta", "Kuberwastaken")).toBe(true);
		expect(nameFitsHandle("Vercel Labs", "vercel-labs")).toBe(true);
		expect(nameFitsHandle("21st.dev", "21st-dev")).toBe(true);
		expect(nameFitsHandle("Google Chrome Labs", "GoogleChromeLabs")).toBe(true);
	});

	test("the name of one product of the account does not", () => {
		expect(nameFitsHandle("Mole", "tw93")).toBe(false);
		expect(nameFitsHandle("Together AI", "nutlope")).toBe(false);
		expect(nameFitsHandle("Major7 Apps", "wshobson")).toBe(false);
		expect(nameFitsHandle("roadmap.sh", "nilbuild")).toBe(false);
		expect(nameFitsHandle("Labs", "acme-labs")).toBe(false);
		expect(nameFitsHandle("AI", "ai")).toBe(false);
	});
});

describe("outletSlug and outletSlugCandidates", () => {
	test("a slug of letters, digits and single dashes, without a dash at the end of a cut", () => {
		expect(outletSlug("The Verge!")).toBe("the-verge");
		expect(outletSlug(`${"a".repeat(79)} b`)).toBe("a".repeat(79));
		expect(outletSlug("***")).toBe("");
	});

	test("an account goes by its handle, then handle and platform, then name, then key", () => {
		expect(
			outletSlugCandidates(ref("https://x.com/OpenAI/status/1"), "OpenAI")
		).toEqual(["openai", "openai-x", "x-com-openai"]);
		expect(
			outletSlugCandidates(ref("https://youtube.com/@Fireship"), "Fireship")
		).toEqual(["fireship", "fireship-youtube", "youtube-com-fireship"]);
	});

	test("a site goes by its name, then its host", () => {
		expect(
			outletSlugCandidates(ref("https://techcrunch.com/a"), "TechCrunch")
		).toEqual(["techcrunch", "techcrunch-com"]);
		expect(outletSlugCandidates(ref("https://techcrunch.com/a"), "")).toEqual([
			"techcrunch-com",
		]);
	});
});
