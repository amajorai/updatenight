import { describe, expect, test } from "bun:test";
import {
	avatarKey,
	canonicalHost,
	hostIconUrl,
	isAccountPublisher,
	type OutletRef,
	outletMatchKeys,
	outletOf,
	outletOfWebsite,
	publisherOutletKeys,
} from "./outlet-key.ts";

const keyOf = (url: string) => outletOf(url)?.key ?? null;

describe("outletOf: sites", () => {
	test("a site is its host, without www, whatever the path", () => {
		expect(
			outletOf("https://www.TechCrunch.com/2026/12/03/story/?utm_source=x")
		).toEqual({
			host: "techcrunch.com",
			key: "techcrunch.com",
			platform: "site",
			website: "https://techcrunch.com",
		});
	});

	test("a subdomain is its own key", () => {
		expect(keyOf("https://blog.cloudflare.com/post")).toBe(
			"blog.cloudflare.com"
		);
	});

	test("bad addresses name no outlet", () => {
		expect(outletOf("")).toBeNull();
		expect(outletOf("not a url")).toBeNull();
		expect(outletOf("ftp://example.com/file")).toBeNull();
		expect(outletOf("javascript:alert(1)")).toBeNull();
		expect(outletOf("https://user:pass@example.com")).toBeNull();
	});
});

describe("outletOf: X", () => {
	test("the account of a post, with the letters it was shared with", () => {
		expect(outletOf("https://twitter.com/OpenAI/status/123?s=20")).toEqual({
			account: "OpenAI",
			host: "x.com",
			key: "x.com/openai",
			platform: "x",
			website: "https://x.com/OpenAI",
		});
		expect(keyOf("https://fxtwitter.com/nutlope/status/1")).toBe(
			"x.com/nutlope"
		);
	});

	test("pages of X and addresses without a handle name no outlet", () => {
		expect(outletOf("https://x.com/i/status/123")).toBeNull();
		expect(outletOf("https://x.com/search?q=ai")).toBeNull();
		expect(outletOf("https://x.com")).toBeNull();
		expect(outletOf("https://x.com/this_handle_is_too_long")).toBeNull();
	});
});

describe("outletOf: YouTube", () => {
	test("a channel by handle, by id (case kept) and by legacy name", () => {
		expect(keyOf("https://www.youtube.com/@OpenAI/videos")).toBe(
			"youtube.com/@openai"
		);
		expect(outletOf("https://youtube.com/@OpenAI")?.account).toBe("OpenAI");
		expect(keyOf("https://youtube.com/channel/UCXZCJLdBC09xxGZ6gcdrc6A")).toBe(
			"youtube.com/channel/UCXZCJLdBC09xxGZ6gcdrc6A"
		);
		expect(keyOf("https://youtube.com/c/Fireship")).toBe(
			"youtube.com/c/fireship"
		);
		expect(keyOf("https://youtube.com/user/LinusTechTips")).toBe(
			"youtube.com/user/linustechtips"
		);
	});

	test("a video does not name its channel", () => {
		expect(outletOf("https://www.youtube.com/watch?v=abc123")).toBeNull();
		expect(outletOf("https://youtu.be/abc123")).toBeNull();
		expect(outletOf("https://youtube.com/shorts/abc123")).toBeNull();
		expect(canonicalHost("https://youtu.be/abc123")).toBe("youtube.com");
	});
});

describe("outletOf: GitHub", () => {
	test("the owner of a repository, release, issue or gist", () => {
		expect(
			outletOf("https://github.com/Vercel/next.js/releases/tag/v15")
		).toMatchObject({
			account: "Vercel",
			key: "github.com/vercel",
			platform: "github",
			website: "https://github.com/Vercel",
		});
		expect(keyOf("https://github.com/orgs/community/discussions/1")).toBe(
			"github.com/community"
		);
		expect(keyOf("https://gist.github.com/karpathy/abc")).toBe(
			"github.com/karpathy"
		);
	});

	test("GitHub's own pages are GitHub", () => {
		expect(keyOf("https://github.com/features/copilot")).toBe("github.com");
		expect(keyOf("https://github.com/trending")).toBe("github.com");
		expect(keyOf("https://github.com/copilot")).toBe("github.com");
		expect(keyOf("https://github.com/mcp/server/x")).toBe("github.com");
		expect(keyOf("https://github.com/models")).toBe("github.com");
	});

	test("a gist address without its owner names no account", () => {
		expect(outletOf("https://gist.github.com/0123456789abcdef0123")).toBeNull();
		expect(
			outletOf("https://gist.github.com/aa5a315d61ae9438b18d0123456789ab")
		).toBeNull();
		expect(keyOf("https://gist.github.com/r44vc0rp")).toBe(
			"github.com/r44vc0rp"
		);
		expect(keyOf("https://gist.github.com/karpathy/0123456789abcdef0123")).toBe(
			"github.com/karpathy"
		);
	});

	test("the gist site's own pages name no account", () => {
		for (const page of [
			"discover",
			"Discover",
			"starred",
			"forked",
			"mine",
			"search?q=llm",
			"login",
			"join",
			"auth/github",
		]) {
			expect(outletOf(`https://gist.github.com/${page}`)).toBeNull();
		}
		// An owner's own list of starred gists is still the owner's.
		expect(keyOf("https://gist.github.com/karpathy/starred")).toBe(
			"github.com/karpathy"
		);
	});
});

describe("outletOf: Hugging Face", () => {
	test("an account's model, space or community post", () => {
		expect(keyOf("https://huggingface.co/Qwen/Qwen3-8B")).toBe(
			"huggingface.co/qwen"
		);
		expect(keyOf("https://huggingface.co/spaces/nvidia/demo")).toBe(
			"huggingface.co/nvidia"
		);
		expect(keyOf("https://huggingface.co/blog/nvidia/nemotron")).toBe(
			"huggingface.co/nvidia"
		);
	});

	test("Hugging Face's own blog, changelog and account are the site", () => {
		expect(keyOf("https://huggingface.co/blog/smolervlm")).toBe(
			"huggingface.co"
		);
		expect(keyOf("https://huggingface.co/changelog/hf-mount")).toBe(
			"huggingface.co"
		);
		expect(keyOf("https://huggingface.co/blog/huggingface/state-of-os")).toBe(
			"huggingface.co"
		);
	});
});

describe("outletOf: LinkedIn, Reddit, Medium, Substack, Bluesky, Threads", () => {
	test("LinkedIn people, companies and the owner of a post", () => {
		expect(keyOf("https://www.linkedin.com/in/satyanadella")).toBe(
			"linkedin.com/in/satyanadella"
		);
		expect(keyOf("https://linkedin.com/company/openai/posts")).toBe(
			"linkedin.com/company/openai"
		);
		const post = outletOf(
			"https://linkedin.com/posts/openai-for-business_today-were-rolling-activity-7311-Kos_"
		);
		expect(post?.key).toBe("linkedin.com/openai-for-business");
		// A post does not say whether its owner is a person or a company.
		expect(post?.website).toBeUndefined();
		expect(
			outletOf("https://linkedin.com/feed/update/urn:li:activity:1")
		).toBeNull();
	});

	test("Reddit communities and users", () => {
		expect(
			keyOf("https://www.reddit.com/r/LocalLLaMA/comments/abc/title")
		).toBe("reddit.com/r/localllama");
		expect(keyOf("https://old.reddit.com/u/spez")).toBe("reddit.com/user/spez");
		expect(outletOf("https://reddit.com/comments/abc")).toBeNull();
	});

	test("Medium writers and publications, never Medium itself", () => {
		expect(keyOf("https://medium.com/@karpathy/software-2-0")).toBe(
			"medium.com/@karpathy"
		);
		expect(keyOf("https://medium.com/netflix-techblog/post")).toBe(
			"medium.com/netflix-techblog"
		);
		expect(outletOf("https://medium.com/p/abc123")).toBeNull();
		expect(keyOf("https://someone.medium.com/post")).toBe("someone.medium.com");
	});

	test("a Substack is its own site, share links included", () => {
		expect(keyOf("https://simonw.substack.com/p/post")).toBe(
			"simonw.substack.com"
		);
		expect(keyOf("https://open.substack.com/pub/Simonw/p/post")).toBe(
			"simonw.substack.com"
		);
		expect(keyOf("https://substack.com/@simonw")).toBe("substack.com/@simonw");
		expect(outletOf("https://substack.com/home/post/p-1")).toBeNull();
	});

	test("Bluesky and Threads accounts", () => {
		expect(keyOf("https://bsky.app/profile/simonwillison.net/post/1")).toBe(
			"bsky.app/profile/simonwillison.net"
		);
		expect(outletOf("https://bsky.app/search")).toBeNull();
		expect(keyOf("https://www.threads.com/@wongmjane/post/abc")).toBe(
			"threads.net/@wongmjane"
		);
		expect(outletOf("https://threads.net/search")).toBeNull();
	});
});

describe("outletMatchKeys", () => {
	test("a site, then the sites above it", () => {
		const ref = outletOf("https://a.blog.cloudflare.com/x");
		expect(ref && outletMatchKeys(ref)).toEqual([
			"a.blog.cloudflare.com",
			"blog.cloudflare.com",
			"cloudflare.com",
		]);
	});

	test("stops at a country suffix", () => {
		const ref = outletOf("https://news.bbc.co.uk/story");
		expect(ref && outletMatchKeys(ref)).toEqual([
			"news.bbc.co.uk",
			"bbc.co.uk",
		]);
	});

	test("sites on shared hosts and Hacker News stand alone", () => {
		for (const url of [
			"https://qwenlm.github.io/blog/qwen3",
			"https://simonw.substack.com/p/x",
			"https://my-app.vercel.app",
			"https://asrgen.streamlit.app",
			"https://demo.hf.space",
			"https://awsdevchallenge.devpost.com",
			"https://news.ycombinator.com/item?id=1",
		]) {
			const ref = outletOf(url);
			expect(ref && outletMatchKeys(ref)).toEqual([ref?.host ?? ""]);
		}
	});

	test("an account stands alone", () => {
		const ref = outletOf("https://x.com/openai/status/1");
		expect(ref && outletMatchKeys(ref)).toEqual(["x.com/openai"]);
	});
});

describe("outletOf: hosts that name no outlet", () => {
	test("stores, file hosts, launch boards and link shorteners name none", () => {
		for (const url of [
			"https://t.co/zbfuvHp4kO",
			"https://bit.ly/abc",
			"https://lnkd.in/abc",
			"https://www.producthunt.com/posts/822184",
			"https://open.spotify.com/show/4ynkzghYMkJDlw9lMxEdfy",
			"https://podcasts.apple.com/us/podcast/x/id1",
			"https://apps.apple.com/us/app/x/id1",
			"https://play.google.com/store/apps/details?id=x",
			"https://docs.google.com/document/d/1",
			"https://sites.google.com/view/cast4",
			"https://chromewebstore.google.com/detail/x",
			"https://www.facebook.com/somepage/posts/1",
		]) {
			expect(outletOf(url)).toBeNull();
		}
	});

	test("Instagram and TikTok are platforms: the account, never a post", () => {
		expect(keyOf("https://www.instagram.com/iam_jiawei/")).toBe(
			"instagram.com/iam_jiawei"
		);
		expect(outletOf("https://instagram.com/p/DFN31j7ATdc")).toBeNull();
		expect(outletOf("https://instagram.com/reel/abc")).toBeNull();
		expect(keyOf("https://www.tiktok.com/@openai/video/1")).toBe(
			"tiktok.com/@openai"
		);
		expect(outletOf("https://tiktok.com/discover/ai")).toBeNull();
	});

	test("a raw GitHub file is its owner's", () => {
		expect(
			keyOf("https://raw.githubusercontent.com/Vercel/next.js/main/x.md")
		).toBe("github.com/vercel");
	});
});

describe("outletOfWebsite and publisherOutletKeys", () => {
	test("a website without a protocol, at the root or a language page", () => {
		expect(outletOfWebsite("cursor.com")?.key).toBe("cursor.com");
		expect(outletOfWebsite("https://www.byteplus.com/en")?.key).toBe(
			"byteplus.com"
		);
		expect(outletOfWebsite("https://affinity.serif.com/en-gb/")?.key).toBe(
			"affinity.serif.com"
		);
		expect(outletOfWebsite(undefined)).toBeNull();
		expect(outletOfWebsite("  ")).toBeNull();
	});

	test("a page deep in someone else's site does not own the site", () => {
		expect(outletOfWebsite("https://microsoft.com/en-us/research/")).toBeNull();
		expect(
			outletOfWebsite("https://developers.google.com/workspace")
		).toBeNull();
		expect(outletOfWebsite("https://apps.apple.com/app/id1")).toBeNull();
	});

	test("a platform website names its account", () => {
		expect(outletOfWebsite("https://huggingface.co/Qwen")?.key).toBe(
			"huggingface.co/qwen"
		);
		expect(outletOfWebsite("https://x.com/exolabs")?.key).toBe("x.com/exolabs");
		expect(outletOfWebsite("https://x.com")).toBeNull();
	});

	test("the website and the GitHub owner of the logo", () => {
		expect(
			publisherOutletKeys({
				logo: "https://github.com/Vercel.png",
				name: "Vercel",
				website: "https://vercel.com",
			})
		).toEqual(["vercel.com", "github.com/vercel"]);
		expect(
			publisherOutletKeys({ logo: "https://vercel.com/icon.png" })
		).toEqual([]);
		expect(publisherOutletKeys({ logo: null, website: null })).toEqual([]);
	});

	test("the owner of the logo counts only when the publisher plainly is that account", () => {
		const avatar = (handle: string) => `https://github.com/${handle}.png`;
		// Named like the handle, or with the account as its website.
		for (const [name, handle, website] of [
			["Astro", "withastro", "https://astro.build/"],
			["LlamaIndex", "run-llama", "https://developers.llamaindex.ai"],
			["rUv", "ruvnet", undefined],
			["Kuber Mehta", "kuberwastaken", "kuber.studio"],
			["Tauri", "tauri-apps", "tauri.app"],
			["BRICKS", "mybigday", "https://github.com/mybigday"],
			["Numman Ali", "numman-ali", "numman-ali.github.io"],
		] as const) {
			expect(
				publisherOutletKeys({ logo: avatar(handle), name, website })
			).toContain(`github.com/${handle}`);
		}
		// A product of the account the AI gave the owner's avatar.
		for (const [name, slug, handle] of [
			["Mole", "mole", "tw93"],
			["Ultracite", "ultracite", "haydenbleasel"],
			["roadmap.sh", "roadmap-sh", "nilbuild"],
			["Mozilla Builders", "mozilla-builders", "asg017"],
			["SmoothUI", "smoothui", "educlopez"],
			["Together AI", "together-ai", "nutlope"],
			["Aloa", "aloa", "raroque"],
			["Major7 Apps", "major7-apps", "wshobson"],
			["Pagefy", "pagefy", "liquidslr"],
		] as const) {
			expect(publisherOutletKeys({ logo: avatar(handle), name, slug })).toEqual(
				[]
			);
		}
		// A slug that is the handle is the account, whatever the name.
		expect(
			publisherOutletKeys({
				logo: avatar("R44VC0RP"),
				name: "GitHub Gist",
				slug: "r44vc0rp",
			})
		).toEqual(["github.com/r44vc0rp"]);
	});

	test("avatarKey names whose repository a publisher came in with", () => {
		expect(
			avatarKey({ logo: "https://github.com/tw93.png", name: "Mole" })
		).toBe("github.com/tw93");
		expect(avatarKey({ logo: "https://mole.fit/icon.png" })).toBeUndefined();
	});

	test("isAccountPublisher reads an account on any platform", () => {
		const ref = outletOf("https://huggingface.co/Qwen") as OutletRef;
		expect(isAccountPublisher({ name: "Qwen" }, ref)).toBe(true);
		expect(
			isAccountPublisher(
				{ name: "Alibaba", website: "https://huggingface.co/Qwen" },
				ref
			)
		).toBe(true);
		expect(isAccountPublisher({ name: "Alibaba" }, ref)).toBe(false);
		expect(
			isAccountPublisher(
				{ name: "Acme" },
				outletOf("https://acme.dev") as OutletRef
			)
		).toBe(false);
	});
});

test("hostIconUrl is the site icon the news cards show", () => {
	expect(hostIconUrl("techcrunch.com")).toBe(
		"https://www.google.com/s2/favicons?domain=techcrunch.com&sz=128"
	);
});
