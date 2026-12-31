import { cn } from "@updatenight/ui/lib/utils";
import { Block, Inline, POST_TEXT } from "@/src/components/community/post-body";
import { type ArticleBlock, parseArticle } from "@/src/lib/article-markdown";
import { ArticlePicture } from "./article-image";

const ARTICLE_TEXT = cn(
	POST_TEXT,
	"text-[17px] text-foreground/85 leading-[1.7] [&>*+*]:mt-5 [&>h2]:mt-9 [&>h3]:mt-7 [&_blockquote]:bg-frame [&_li+li]:mt-1.5"
);

function ArticlePart({ block }: { block: ArticleBlock }) {
	if (block.kind === "heading") {
		const words = <Inline tokens={block.children} />;
		return block.level === 2 ? (
			<h2 className="font-semibold text-[23px] text-foreground leading-snug tracking-[-0.01em]">
				{words}
			</h2>
		) : (
			<h3 className="font-semibold text-[19px] text-foreground leading-snug">
				{words}
			</h3>
		);
	}
	if (block.kind === "code") {
		return (
			<pre
				className="overflow-x-auto rounded-2xl bg-frame px-4 py-3.5 font-mono text-[14px] text-foreground leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard reader scrolls the long line; Safari gives a scrolling box no focus by itself
				tabIndex={0}
			>
				<code>{block.text}</code>
			</pre>
		);
	}
	if (block.kind === "image") {
		return <ArticlePicture alt={block.alt} src={block.src} />;
	}
	return <Block block={block} />;
}

/** The text of an article. Everything in it is text or a known part: no HTML. */
export function ArticleBody({ markdown }: { markdown: string }) {
	return (
		<div className={cn(ARTICLE_TEXT, "break-words")}>
			{parseArticle(markdown).map((block, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the parts of a text keep their order
				<ArticlePart block={block} key={index} />
			))}
		</div>
	);
}
