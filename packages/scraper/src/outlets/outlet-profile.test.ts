import { describe, expect, test } from "bun:test";
import { fakeNet } from "./fake-outlets.ts";
import { type OutletRef, outletOf } from "./outlet-key.ts";
import { lookUpOutlet, outletProfile } from "./outlet-profile.ts";

const VIDEO = "https://www.youtube.com/watch?v=abc123";
const OEMBED = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(VIDEO)}`;
const FX_OPENAI = "https://api.fxtwitter.com/OpenAI";

function ref(url: string): OutletRef {
	const found = outletOf(url);
	if (!found) {
		throw new Error(`no outlet for ${url}`);
	}
	return found;
}

describe("lookUpOutlet", () => {
	test("asks YouTube for the channel of a video", async () => {
		const net = fakeNet({
			[OEMBED]: JSON.stringify({
				author_name: "OpenAI",
				author_url: "https://www.youtube.com/@OpenAI",
			}),
		});
		const found = await lookUpOutlet(VIDEO, net);
		expect(found.name).toBe("OpenAI");
		expect(found.ref?.key).toBe("youtube.com/@openai");
	});

	test("a video YouTube does not answer for, or no network, names no outlet", async () => {
		expect((await lookUpOutlet(VIDEO, fakeNet())).ref).toBeNull();
		expect(
			(await lookUpOutlet(VIDEO, fakeNet({}, { fail: true }))).ref
		).toBeNull();
		expect(
			(await lookUpOutlet(VIDEO, fakeNet({ [OEMBED]: "not json" }))).ref
		).toBeNull();
		expect((await lookUpOutlet(VIDEO)).ref).toBeNull();
	});

	test("asks nobody when the address names its outlet", async () => {
		const net = fakeNet();
		const found = await lookUpOutlet("https://techcrunch.com/a", net);
		expect(found.ref?.key).toBe("techcrunch.com");
		expect(net.asked).toEqual([]);
		expect(
			(await lookUpOutlet("https://x.com/i/status/1", net)).ref
		).toBeNull();
		expect(net.asked).toEqual([]);
	});
});

describe("outletProfile", () => {
	test("a site gets its site icon and asks nobody", async () => {
		const net = fakeNet();
		expect(await outletProfile(ref("https://blog.google/a"), net)).toEqual({
			logo: "https://www.google.com/s2/favicons?domain=blog.google&sz=128",
		});
		expect(net.asked).toEqual([]);
	});

	test("a GitHub owner gets its avatar", async () => {
		expect(
			await outletProfile(ref("https://github.com/Vercel/next.js"))
		).toEqual({
			logo: "https://github.com/Vercel.png",
		});
	});

	test("an X account gets its name, bio and large avatar, copied to R2 when it is configured", async () => {
		const answer = JSON.stringify({
			user: {
				avatar_url: "https://pbs.twimg.com/profile_images/1/a_normal.jpg",
				description: "Building safe AGI.",
				name: "OpenAI",
			},
		});
		const direct = await outletProfile(
			ref("https://x.com/OpenAI/status/1"),
			fakeNet({ [FX_OPENAI]: answer })
		);
		expect(direct).toEqual({
			description: "Building safe AGI.",
			logo: "https://pbs.twimg.com/profile_images/1/a_400x400.jpg",
			name: "OpenAI",
		});
		const net = fakeNet(
			{ [FX_OPENAI]: answer },
			{ storage: "https://r2.test" }
		);
		const copied = await outletProfile(
			ref("https://x.com/OpenAI/status/1"),
			net
		);
		expect(copied.logo).toBe("https://r2.test/x.com/openai.png");
		expect(net.stored).toEqual([
			"https://pbs.twimg.com/profile_images/1/a_400x400.jpg",
		]);
	});

	test("a YouTube channel gets the name and picture of its page", async () => {
		const page =
			'<meta property="og:title" content="Fireship &amp; Co"><meta property="og:image" content="https://yt3.ggpht.com/a=s900&amp;c=k">';
		const profile = await outletProfile(
			ref("https://youtube.com/@Fireship"),
			fakeNet({ "https://www.youtube.com/@fireship": page })
		);
		expect(profile).toEqual({
			logo: "https://yt3.ggpht.com/a=s900&c=k",
			name: "Fireship & Co",
		});
	});

	test("a lookup that fails or times out still gives a profile with the site icon", async () => {
		const x = ref("https://x.com/OpenAI/status/1");
		const icon = "https://www.google.com/s2/favicons?domain=x.com&sz=128";
		expect(await outletProfile(x, fakeNet({}, { fail: true }))).toEqual({
			logo: icon,
		});
		expect(await outletProfile(x, fakeNet({ [FX_OPENAI]: "{" }))).toEqual({
			logo: icon,
		});
		expect(await outletProfile(x)).toEqual({ logo: icon });
	});

	test("a copy to R2 that fails keeps the direct address", async () => {
		const net = fakeNet({
			[FX_OPENAI]: JSON.stringify({
				user: { avatar_url: "https://pbs.twimg.com/a.jpg" },
			}),
		});
		net.storeLogo = () => Promise.reject(new Error("R2 is down"));
		expect((await outletProfile(ref("https://x.com/OpenAI"), net)).logo).toBe(
			"https://pbs.twimg.com/a.jpg"
		);
	});
});
