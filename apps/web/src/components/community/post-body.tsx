import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";
import { ownSitePath } from "@/src/lib/own-site-path";
import {
	type BlockToken,
	type InlineToken,
	parsePost,
} from "@/src/lib/post-markdown";
import { SITE_HOST } from "@/src/lib/site";
import { MentionLink } from "./mentions/mention-link";

/**
 * The look of the words of a post, shared by the editor of the composer and
 * the post card, so a post reads the same while it is written and after.
 * Quotes sit on a soft fill instead of a rule.
 */
export const POST_TEXT =
	"text-[15px] leading-relaxed [&>*+*]:mt-2.5 [&_blockquote]:rounded-xl [&_blockquote]:bg-background [&_blockquote]:px-3.5 [&_blockquote]:py-2.5 [&_blockquote]:text-foreground/70 [&_li+li]:mt-1 [&_li]:pl-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_s]:text-foreground/50 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_li::marker]:text-foreground/40";

const PROTOCOL_RE = /^https?:\/\/(www\.)?/;
const TRAILING_SLASH_RE = /\/$/;
const SHOWN_LINK_LENGTH = 42;
const MARK_TAGS = { bold: "strong", italic: "em", strike: "s" } as const;
const LINK_CLASS =
	"break-words text-foreground underline decoration-foreground/30 underline-offset-[3px] transition-colors hover:decoration-foreground";

/** A web address as people read it: no protocol, and cut when it is long. */
function shortAddress(href: string): string {
	const short = href.replace(PROTOCOL_RE, "").replace(TRAILING_SLASH_RE, "");
	return short.length > SHOWN_LINK_LENGTH
		? `${short.slice(0, SHOWN_LINK_LENGTH - 1)}…`
		: short;
}

/** Words with their styling and links; an article uses it too. */
export function Inline({ tokens }: { tokens: InlineToken[] }): ReactNode {
	return tokens.map((token, index) => {
		const key = `${index}-${token.kind}`;
		if (token.kind === "text") {
			return token.text;
		}
		if (token.kind === "mention") {
			return <MentionLink handle={token.handle} key={key} name={token.name} />;
		}
		if (token.kind === "code") {
			return (
				<code
					className="rounded-md bg-frame px-1.5 py-0.5 font-mono text-[0.88em]"
					key={key}
				>
					{token.text}
				</code>
			);
		}
		if (token.kind === "link") {
			const only = token.children.length === 1 ? token.children[0] : undefined;
			const bare = only?.kind === "text" && only.text === token.href;
			const words = bare ? (
				shortAddress(token.href)
			) : (
				<Inline tokens={token.children} />
			);
			// A link to our own site opens in place, like the app's own links.
			const own = ownSitePath(token.href, SITE_HOST);
			if (own !== null) {
				return (
					<Link className={LINK_CLASS} href={own} key={key}>
						{words}
					</Link>
				);
			}
			return (
				<a
					className={LINK_CLASS}
					href={token.href}
					key={key}
					rel="noopener noreferrer nofollow ugc"
					target="_blank"
				>
					{words}
				</a>
			);
		}
		const Mark = MARK_TAGS[token.kind];
		return (
			<Mark key={key}>
				<Inline tokens={token.children} />
			</Mark>
		);
	});
}

/** A paragraph, a quote or a list; an article uses it too. */
export function Block({ block }: { block: BlockToken }) {
	if (block.kind === "quote") {
		return (
			<blockquote className="whitespace-pre-wrap">
				<Inline tokens={block.children} />
			</blockquote>
		);
	}
	if (block.kind === "bullets" || block.kind === "numbers") {
		const items = block.items.map((item, index) => (
			// biome-ignore lint/suspicious/noArrayIndexKey: the items of a saved post never move
			<li key={index}>
				<Inline tokens={item} />
			</li>
		));
		return block.kind === "numbers" ? (
			<ol start={block.start}>{items}</ol>
		) : (
			<ul>{items}</ul>
		);
	}
	return (
		<p className="whitespace-pre-wrap">
			<Inline tokens={block.children} />
		</p>
	);
}

/** The words of a post, with its styling, quotes, lists, links and mentions. */
export function PostBody({
	body,
	className,
}: {
	body: string;
	className?: string;
}) {
	return (
		<div className={cn(POST_TEXT, "break-words", className)}>
			{parsePost(body).map((block, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the blocks of a saved post never move
				<Block block={block} key={index} />
			))}
		</div>
	);
}
