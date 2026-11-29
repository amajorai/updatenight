/**
 * The head commit of a public GitHub repository without the GitHub API and
 * its rate limit: the first ref line of the git smart HTTP advertisement.
 */
import type { IncomingMessage } from "node:http";
import {
	openPublicResponse,
	PublicFetchError,
} from "../component-libraries.ts";
import type { GithubRepoRef } from "./github-tree.ts";

/** Bytes read from an advertisement at most. The first ref line comes first. */
export const MAX_REFS_BYTES = 64 * 1024;
const SHA_RE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const ZERO_SHA_RE = /^0+$/;
const PKT_LENGTH_RE = /^[0-9a-f]{4}$/i;
const SYMREF_HEAD_RE = /(?:^| )symref=HEAD:(\S+)/;
const LOGIN_PATH_RE = /^\/(login|session|signup)(?:\/|$)/;
const TRAILING_NEWLINE_RE = /\n$/;
const GIT_SUFFIX_RE = /\.git$/;
const ADVERTISEMENT_CONTENT_TYPE =
	"application/x-git-upload-pack-advertisement";

export interface FirstRef {
	/** The default branch from the `symref=HEAD:` capability, when named. */
	defaultBranch?: string;
	/** The repository has no commits yet. */
	empty: boolean;
	refName: string;
	sha?: string;
}

/**
 * Parses pkt-lines from the start of an advertisement until the first ref
 * line. Returns undefined while that line is not complete yet (read more),
 * and throws when the bytes are not an upload-pack advertisement.
 */
export function parseFirstRef(bytes: Uint8Array): FirstRef | undefined {
	const decoder = new TextDecoder();
	let offset = 0;
	while (offset + 4 <= bytes.length) {
		const lengthText = decoder.decode(bytes.subarray(offset, offset + 4));
		if (!PKT_LENGTH_RE.test(lengthText)) {
			throw new Error("Not a git upload-pack advertisement");
		}
		const length = Number.parseInt(lengthText, 16);
		if (length === 0) {
			offset += 4;
			continue;
		}
		if (length < 4) {
			throw new Error("Not a git upload-pack advertisement");
		}
		if (offset + length > bytes.length) {
			return;
		}
		const line = decoder
			.decode(bytes.subarray(offset + 4, offset + length))
			.replace(TRAILING_NEWLINE_RE, "");
		offset += length;
		if (line.startsWith("# service=")) {
			continue;
		}
		const nul = line.indexOf("\0");
		const refPart = nul === -1 ? line : line.slice(0, nul);
		const capabilities = nul === -1 ? "" : line.slice(nul + 1);
		const [sha, refName] = refPart.split(" ");
		if (!(sha && refName && SHA_RE.test(sha))) {
			throw new Error("Not a git upload-pack advertisement");
		}
		const empty = ZERO_SHA_RE.test(sha);
		return {
			defaultBranch: SYMREF_HEAD_RE.exec(capabilities)?.[1]?.replace(
				"refs/heads/",
				""
			),
			empty,
			refName,
			sha: empty ? undefined : sha,
		};
	}
	return;
}

/**
 * Reads the response only until the first ref line is complete, then stops
 * the download. Never reads more than 64 KB.
 */
export async function readFirstRef(
	response: IncomingMessage
): Promise<FirstRef> {
	const buffer = new Uint8Array(MAX_REFS_BYTES);
	let length = 0;
	try {
		for await (const chunk of response) {
			const bytes: Uint8Array =
				typeof chunk === "string" ? Buffer.from(chunk) : chunk;
			const room = MAX_REFS_BYTES - length;
			buffer.set(bytes.subarray(0, room), length);
			length += Math.min(bytes.byteLength, room);
			const first = parseFirstRef(buffer.subarray(0, length));
			if (first) {
				return first;
			}
			if (length >= MAX_REFS_BYTES) {
				throw new Error("The first ref line is longer than 64 KB");
			}
		}
	} finally {
		response.destroy();
	}
	throw new Error("The advertisement ended before the first ref line");
}

export type GithubHeadResult =
	| {
			defaultBranch?: string;
			empty: boolean;
			moved?: GithubRepoRef;
			sha?: string;
			status: "ok";
	  }
	| { reason: string; status: "unavailable" }
	| { reason: string; status: "error" };

function infoRefsUrl(ref: GithubRepoRef): string {
	return `https://github.com/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}.git/info/refs?service=git-upload-pack`;
}

/** Owner and repository named by an info/refs URL on github.com. */
function refFromInfoRefsUrl(value: string): GithubRepoRef | undefined {
	const parts = new URL(value).pathname.split("/");
	const owner = parts[1];
	const repo = parts[2]?.replace(GIT_SUFFIX_RE, "");
	return owner && repo
		? { owner: decodeURIComponent(owner), repo: decodeURIComponent(repo) }
		: undefined;
}

export interface GithubHeadNetwork {
	openPublicResponse: typeof openPublicResponse;
}

/**
 * The head commit of `owner/repo`. Redirects are followed only on
 * github.com (a renamed repository); a redirect to the login page, 401 and
 * 404 mean the repository is gone or private.
 */
export async function fetchGithubHead(
	ref: GithubRepoRef,
	network: GithubHeadNetwork = { openPublicResponse }
): Promise<GithubHeadResult> {
	const url = infoRefsUrl(ref);
	try {
		const opened = await network.openPublicResponse(url, {
			accept: `${ADVERTISEMENT_CONTENT_TYPE}, */*;q=0.1`,
			allowRedirect: (_from, to) =>
				to.hostname === "github.com" && !LOGIN_PATH_RE.test(to.pathname),
		});
		const first = await readFirstRef(opened.response);
		const finalRef = refFromInfoRefsUrl(opened.url);
		const moved =
			finalRef &&
			(finalRef.owner.toLowerCase() !== ref.owner.toLowerCase() ||
				finalRef.repo.toLowerCase() !== ref.repo.toLowerCase())
				? finalRef
				: undefined;
		return {
			defaultBranch: first.defaultBranch,
			empty: first.empty,
			moved,
			sha: first.sha,
			status: "ok",
		};
	} catch (error) {
		if (error instanceof PublicFetchError) {
			if (error.code === "redirect") {
				return { reason: "redirected to a login page", status: "unavailable" };
			}
			if (
				error.code === "http" &&
				(error.status === 401 || error.status === 404)
			) {
				return { reason: `HTTP ${error.status}`, status: "unavailable" };
			}
		}
		return {
			reason:
				error instanceof Error ? error.message.slice(0, 300) : String(error),
			status: "error",
		};
	}
}
