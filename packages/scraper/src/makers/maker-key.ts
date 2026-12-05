/**
 * Who made a tool, read from its addresses. Pure functions: no network, no
 * database. A maker is a publisher like a news outlet, and its key is the
 * same kind of key (outlet-key.ts), so a maker that also publishes news has
 * one profile: the GitHub owner of its repository ("github.com/vercel"),
 * else the site of its homepage ("kibo-ui.com").
 */

import { GITHUB_PAGES_HOST, NO_OUTLET_HOSTS } from "../outlets/outlet-hosts.ts";
import {
	canonicalHost,
	type OutletRef,
	outletOf,
} from "../outlets/outlet-key.ts";
import {
	compactFitsLabel,
	compactName,
	plainLabel,
} from "../outlets/outlet-name.ts";
import { MAKER_PLATFORMS, UPLOAD_HOSTS } from "./maker-hosts.ts";

/** Why an address names no maker. */
export type NoMakerReason =
	/** Not an http(s) address. */
	| "bad-address"
	/** A store, a launch board or a link shortener (outlet-hosts.ts). */
	| "store"
	/** A package, paper or listing someone uploaded to a registry. */
	| "upload"
	/** A platform page that names no account, or a community. */
	| "platform";

export type MakerOf = { ref: OutletRef } | { reason: NoMakerReason };

export interface MakerAddresses {
	homepageUrl?: string | null;
	repoUrl?: string | null;
}

const ROOT_PATH_RE = /^\/*$/;

function hasPath(url: string): boolean {
	try {
		return !ROOT_PATH_RE.test(new URL(url.trim()).pathname);
	} catch {
		return false;
	}
}

/** "<owner>.github.io" is the GitHub owner's own page. */
function githubPagesOwner(host: string): OutletRef | null {
	if (!host.endsWith(`.${GITHUB_PAGES_HOST}`)) {
		return null;
	}
	const labels = host.split(".");
	const owner = labels.at(-3) ?? "";
	const ref = outletOf(`https://github.com/${owner}`);
	return ref?.account ? ref : null;
}

/** The maker one address names, or why it names none. */
export function makerOfAddress(url: string): MakerOf {
	const host = canonicalHost(url);
	if (!host) {
		return { reason: "bad-address" };
	}
	if (NO_OUTLET_HOSTS.has(host)) {
		return { reason: "store" };
	}
	const pages = githubPagesOwner(host);
	if (pages) {
		return { ref: pages };
	}
	const ref = outletOf(url);
	if (!(ref && MAKER_PLATFORMS.has(ref.platform))) {
		return { reason: "platform" };
	}
	if (ref.platform === "site" && UPLOAD_HOSTS.has(ref.host) && hasPath(url)) {
		return { reason: "upload" };
	}
	return { ref };
}

/**
 * The maker of a tool: the account that owns its repository, else what its
 * homepage names. A repository that names no account (a self-hosted git
 * site, a registry page) leaves the choice to the homepage.
 */
export function makerOf(entry: MakerAddresses): MakerOf {
	if (entry.repoUrl) {
		const fromRepo = makerOfAddress(entry.repoUrl);
		if ("ref" in fromRepo && fromRepo.ref.account) {
			return fromRepo;
		}
	}
	return makerOfAddress(entry.homepageUrl ?? "");
}

/**
 * Every maker key a tool answers to, for reading which publisher the tools
 * of a maker already name: its repository's account and its homepage's.
 */
export function makerKeysOf(entry: MakerAddresses): string[] {
	const keys = new Set<string>();
	for (const url of [entry.repoUrl, entry.homepageUrl]) {
		const found = url ? makerOfAddress(url) : null;
		if (found && "ref" in found) {
			keys.add(found.ref.key);
		}
	}
	return [...keys];
}

const MAX_NAME = 100;

/**
 * The labels a tool's name may be: the handle of an account, or the labels
 * of a site's host without its last one ("kibo-ui" of kibo-ui.com).
 */
function nameLabels(ref: OutletRef): string[] {
	const labels = ref.account ? [ref.account] : ref.host.split(".").slice(0, -1);
	return labels.map(plainLabel);
}

/**
 * The tool's name when it is plainly the maker's name too: written out, it
 * is the handle or a label of the host ("Kibo UI" at kibo-ui.com, "GLHF" at
 * glhf.chat, "Browser Use" of github.com/browser-use). A product named after
 * its maker and more ("Vercel AI SDK") is not the maker's name.
 */
export function makerNameOf(
	ref: OutletRef,
	toolName: string | undefined
): string | undefined {
	const name = (toolName ?? "").trim().slice(0, MAX_NAME).trim();
	const compact = compactName(name);
	const fits = nameLabels(ref).some((label) =>
		compactFitsLabel(compact, label)
	);
	return fits ? name : undefined;
}
