/**
 * What the web says about an outlet: the channel behind a YouTube video,
 * and the name, picture and description of an account. Every lookup is
 * optional: an outlet without an answer still gets a profile, by the name
 * its stories carry.
 */
import { createHash } from "node:crypto";
import { BROWSER_USER_AGENT, type FetchText } from "../auto/http.ts";
import {
	canonicalHost,
	hostIconUrl,
	type OutletRef,
	outletOf,
} from "./outlet-key.ts";

export interface OutletProfile {
	description?: string;
	logo?: string;
	name?: string;
}

export interface OutletNet {
	fetchText: FetchText;
	/**
	 * Copies a picture into our storage and answers its address there, or
	 * undefined when it could not: the address of an account picture changes
	 * whenever its owner changes the picture.
	 */
	storeLogo?: (
		outletKey: string,
		pictureUrl: string
	) => Promise<string | undefined>;
}

const LOOKUP_TIMEOUT_MS = 10_000;
const MAX_DESCRIPTION = 500;
const X_SMALL_AVATAR_RE = /_normal(\.[a-z]+)$/i;
const OG_IMAGE_RE =
	/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i;
const OG_TITLE_RE =
	/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i;
const AMP_RE = /&amp;/g;

function record(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null
		? (value as Record<string, unknown>)
		: {};
}

function text(value: unknown, max = 200): string | undefined {
	const trimmed = typeof value === "string" ? value.trim() : "";
	return trimmed ? trimmed.slice(0, max) : undefined;
}

async function getJson(net: OutletNet, url: string): Promise<unknown> {
	const response = await net.fetchText(url, {
		headers: { accept: "application/json", "user-agent": BROWSER_USER_AGENT },
		maxBytes: 500_000,
		timeoutMs: LOOKUP_TIMEOUT_MS,
	});
	return response.status === 200 ? JSON.parse(response.text) : undefined;
}

/**
 * The outlet of a story. A YouTube video address does not name its channel,
 * so YouTube is asked for it; when it does not answer, the story has no
 * outlet yet and the next sweep asks again.
 */
export async function lookUpOutlet(
	url: string,
	net?: OutletNet
): Promise<{ name?: string; ref: OutletRef | null }> {
	const ref = outletOf(url);
	if (ref || !net || canonicalHost(url) !== "youtube.com") {
		return { ref };
	}
	try {
		const answer = record(
			await getJson(
				net,
				`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
			)
		);
		const channel = outletOf(text(answer.author_url, 500) ?? "");
		if (channel?.platform === "youtube" && channel.account) {
			return { name: text(answer.author_name), ref: channel };
		}
	} catch {
		// A private or removed video has no answer.
	}
	return { ref };
}

async function stored(
	net: OutletNet,
	ref: OutletRef,
	picture: string | undefined
): Promise<string | undefined> {
	if (!picture) {
		return;
	}
	const copy = await net.storeLogo?.(ref.key, picture).catch(() => undefined);
	return copy ?? picture;
}

async function xProfile(
	net: OutletNet,
	ref: OutletRef
): Promise<OutletProfile> {
	const answer = record(
		await getJson(net, `https://api.fxtwitter.com/${ref.account}`)
	);
	const user = record(answer.user);
	const avatar = text(user.avatar_url, 500)?.replace(
		X_SMALL_AVATAR_RE,
		"_400x400$1"
	);
	return {
		name: text(user.name),
		description: text(user.description, MAX_DESCRIPTION),
		logo: await stored(net, ref, avatar),
	};
}

async function youtubeProfile(
	net: OutletNet,
	ref: OutletRef
): Promise<OutletProfile> {
	const page = await net.fetchText(`https://www.${ref.key}`, {
		headers: { "accept-language": "en", "user-agent": BROWSER_USER_AGENT },
		maxBytes: 2_000_000,
		timeoutMs: LOOKUP_TIMEOUT_MS,
	});
	if (page.status !== 200) {
		return {};
	}
	const picture = OG_IMAGE_RE.exec(page.text)?.[1]?.replace(AMP_RE, "&");
	return {
		name: text(OG_TITLE_RE.exec(page.text)?.[1]?.replace(AMP_RE, "&")),
		logo: await stored(net, ref, picture),
	};
}

/** The picture an outlet has without asking anyone. */
function plainLogo(ref: OutletRef): string {
	return ref.platform === "github" && ref.account
		? `https://github.com/${ref.account}.png`
		: hostIconUrl(ref.host);
}

/**
 * Name, picture and description of an outlet. Never throws: without a
 * network, or without an answer, the picture is the icon of its host.
 */
export async function outletProfile(
	ref: OutletRef,
	net?: OutletNet
): Promise<OutletProfile> {
	let profile: OutletProfile = {};
	if (net && ref.account) {
		try {
			if (ref.platform === "x") {
				profile = await xProfile(net, ref);
			} else if (ref.platform === "youtube") {
				profile = await youtubeProfile(net, ref);
			}
		} catch {
			// The lookup is extra; the profile is made without it.
		}
	}
	return { ...profile, logo: profile.logo ?? plainLogo(ref) };
}

const IMAGE_TYPE_RE = /^image\/(png|jpe?g|webp|gif|avif)\b/i;
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** The real network and storage: guarded fetches, copies in the R2 bucket. */
export async function loadOutletNet(): Promise<OutletNet> {
	const { createFetchText } = await import("../auto/http.ts");
	const { fetchPublicBytes } = await import("../bulk/news-image-fetch.ts");
	const { isR2Configured, uploadToR2 } = await import("@updatenight/ai");
	const storeLogo = async (outletKey: string, pictureUrl: string) => {
		const picture = await fetchPublicBytes(pictureUrl, {
			accept: "image/webp,image/png,image/jpeg,image/*;q=0.8",
			contentType: IMAGE_TYPE_RE,
			maxBytes: MAX_LOGO_BYTES,
		});
		const type = IMAGE_TYPE_RE.exec(picture.contentType)?.[1] ?? "jpg";
		const name = createHash("sha256")
			.update(outletKey)
			.digest("hex")
			.slice(0, 24);
		const url = await uploadToR2(
			picture.bytes,
			`brand-logos/outlets/${name}.${type.replace("jpeg", "jpg")}`,
			picture.contentType
		);
		return url ?? undefined;
	};
	return {
		fetchText: createFetchText(),
		...(isR2Configured() ? { storeLogo } : {}),
	};
}
