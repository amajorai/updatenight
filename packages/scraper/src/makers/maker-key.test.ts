import { describe, expect, test } from "bun:test";
import {
	makerKeysOf,
	makerNameOf,
	makerOf,
	makerOfAddress,
} from "./maker-key.ts";

const keyOf = (entry: { homepageUrl?: string; repoUrl?: string }) => {
	const found = makerOf(entry);
	return "ref" in found ? found.ref.key : found.reason;
};

describe("makerOf: the repository first", () => {
	test("the GitHub owner of the repository is the maker, whatever the homepage", () => {
		expect(
			keyOf({
				homepageUrl: "https://ai-sdk.dev",
				repoUrl: "https://github.com/vercel/ai",
			})
		).toBe("github.com/vercel");
		expect(
			keyOf({
				homepageUrl: "https://npmjs.com/package/x",
				repoUrl: "https://github.com/Vercel-Labs/agent-browser",
			})
		).toBe("github.com/vercel-labs");
	});

	test("the account keeps the letters of the address for its name", () => {
		const found = makerOf({ repoUrl: "https://github.com/Kuberwastaken/x" });
		expect("ref" in found && found.ref).toMatchObject({
			account: "Kuberwastaken",
			key: "github.com/kuberwastaken",
			platform: "github",
			website: "https://github.com/Kuberwastaken",
		});
	});

	test("a repository that names no account leaves it to the homepage", () => {
		expect(
			keyOf({
				homepageUrl: "https://www.postgresql.org/",
				repoUrl: "https://git.postgresql.org/git/postgresql.git",
			})
		).toBe("postgresql.org");
		expect(
			keyOf({
				homepageUrl: "https://acme.dev",
				repoUrl: "https://gitlab.com/acme/tool",
			})
		).toBe("acme.dev");
		expect(
			keyOf({
				homepageUrl: "https://acme.dev",
				repoUrl: "https://github.com/features/copilot",
			})
		).toBe("acme.dev");
	});

	test("a Hugging Face account is its owner", () => {
		expect(keyOf({ homepageUrl: "https://huggingface.co/cmpatino/nano" })).toBe(
			"huggingface.co/cmpatino"
		);
		expect(
			keyOf({
				homepageUrl: "https://huggingface.co/spaces/JeffreyXiang/TRELLIS",
			})
		).toBe("huggingface.co/jeffreyxiang");
	});
});

describe("makerOf: the homepage", () => {
	test("a site is its host, without www and tracking", () => {
		expect(keyOf({ homepageUrl: "https://www.kibo-ui.com/" })).toBe(
			"kibo-ui.com"
		);
		expect(
			keyOf({ homepageUrl: "https://anthropic.com?ref=updatenight" })
		).toBe("anthropic.com");
		expect(keyOf({ homepageUrl: "https://ui.paceui.com/docs" })).toBe(
			"ui.paceui.com"
		);
	});

	test("GitHub Pages and gists belong to their GitHub owner", () => {
		expect(keyOf({ homepageUrl: "https://block.github.io/goose" })).toBe(
			"github.com/block"
		);
		expect(keyOf({ homepageUrl: "https://XanDemon.github.io/icons" })).toBe(
			"github.com/xandemon"
		);
		expect(
			keyOf({ homepageUrl: "https://gist.github.com/karpathy/8627fe" })
		).toBe("github.com/karpathy");
		// The gist site's own list of gists is nobody's.
		expect(keyOf({ homepageUrl: "https://gist.github.com/discover" })).toBe(
			"platform"
		);
	});

	test("a site on a shared host is its own, never the host's", () => {
		expect(keyOf({ homepageUrl: "https://goey-toast.vercel.app" })).toBe(
			"goey-toast.vercel.app"
		);
		expect(keyOf({ homepageUrl: "https://asrgen.streamlit.app" })).toBe(
			"asrgen.streamlit.app"
		);
	});

	test("stores, launch boards and shorteners name no maker", () => {
		for (const url of [
			"https://apps.apple.com/us/app/google-ai-edge-gallery/id6749645337",
			"https://chromewebstore.google.com/detail/x/abc",
			"https://marketplace.visualstudio.com/items?itemName=a.b",
			"https://play.google.com/store/apps/details?id=x",
			"https://producthunt.com/posts/division-null",
			"https://t.co/abc",
		]) {
			expect(keyOf({ homepageUrl: url })).toBe("store");
		}
	});

	test("an upload to a registry, archive or playground names no maker", () => {
		for (const url of [
			"https://npmjs.com/package/bohoauth",
			"https://www.npmjs.com/package/dependency-cruiser",
			"https://pypi.org/project/x",
			"https://crates.io/crates/x",
			"https://arxiv.org/abs/2512.01797",
			"https://codepen.io/someone/pen/x",
			"https://huggingface.co/blog/some-post",
			"https://github.com/marketplace/actions/x",
			"https://gitlab.com/acme/tool",
		]) {
			expect(keyOf({ homepageUrl: url })).toBe("upload");
		}
	});

	test("the front page of such a host is the host's own", () => {
		expect(keyOf({ homepageUrl: "https://npmjs.com" })).toBe("npmjs.com");
		expect(keyOf({ homepageUrl: "https://ollama.com/" })).toBe("ollama.com");
	});

	test("a platform page without an account, or a community, names no maker", () => {
		expect(keyOf({ homepageUrl: "https://x.com/i/status/1" })).toBe("platform");
		expect(keyOf({ homepageUrl: "https://youtube.com/watch?v=abc" })).toBe(
			"platform"
		);
		expect(keyOf({ homepageUrl: "https://reddit.com/r/localllama" })).toBe(
			"platform"
		);
	});

	test("an account on a social platform is its maker", () => {
		expect(keyOf({ homepageUrl: "https://x.com/aidenybai" })).toBe(
			"x.com/aidenybai"
		);
	});

	test("no address is a bad address", () => {
		expect(keyOf({})).toBe("bad-address");
		expect(keyOf({ homepageUrl: "not a url" })).toBe("bad-address");
		expect(makerOfAddress("ftp://acme.dev")).toEqual({ reason: "bad-address" });
	});
});

describe("makerKeysOf", () => {
	test("both the repository's account and the homepage's site", () => {
		expect(
			makerKeysOf({
				homepageUrl: "https://ai-sdk.dev",
				repoUrl: "https://github.com/vercel/ai",
			})
		).toEqual(["github.com/vercel", "ai-sdk.dev"]);
		expect(
			makerKeysOf({ homepageUrl: "https://npmjs.com/package/x", repoUrl: null })
		).toEqual([]);
	});
});

describe("makerNameOf", () => {
	const site = (host: string) => {
		const found = makerOf({ homepageUrl: `https://${host}` });
		if (!("ref" in found)) {
			throw new Error(host);
		}
		return found.ref;
	};
	const github = (owner: string) => {
		const found = makerOf({ repoUrl: `https://github.com/${owner}/x` });
		if (!("ref" in found)) {
			throw new Error(owner);
		}
		return found.ref;
	};

	test("a tool named like its site or its account names its maker", () => {
		expect(makerNameOf(site("kibo-ui.com"), "Kibo UI")).toBe("Kibo UI");
		expect(makerNameOf(site("glhf.chat"), "GLHF")).toBe("GLHF");
		expect(makerNameOf(site("ui.paceui.com"), "PaceUI")).toBe("PaceUI");
		expect(makerNameOf(site("glisse.kelvinzhang.com"), "Glisse")).toBe(
			"Glisse"
		);
		expect(makerNameOf(github("browser-use"), "Browser Use")).toBe(
			"Browser Use"
		);
		expect(makerNameOf(github("qwenlm"), "Qwen")).toBe("Qwen");
	});

	test("a product named after its maker and more does not", () => {
		expect(makerNameOf(github("vercel"), "Vercel AI SDK")).toBeUndefined();
		expect(makerNameOf(github("karpathy"), "nanochat")).toBeUndefined();
		expect(makerNameOf(site("bbycroft.net"), "LLM Visualization")).toBe(
			undefined
		);
	});

	test("the last label of a host is never a name, nor a short one", () => {
		expect(makerNameOf(site("acme.dev"), "Dev")).toBeUndefined();
		expect(makerNameOf(site("ai.acme.dev"), "AI")).toBeUndefined();
		expect(makerNameOf(site("acme.dev"), undefined)).toBeUndefined();
	});
});
