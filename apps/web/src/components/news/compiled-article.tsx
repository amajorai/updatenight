import type {
	NewsCompiled,
	NewsCompiledSentence,
} from "@updatenight/types/news";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Layers } from "lucide-react";
import { withRef } from "@/src/lib/news";

type Source = NewsCompiled["sources"][number];

/** What every place that shows a compiled article says about it. */
export function compiledLabel({ sources }: Pick<NewsCompiled, "sources">) {
	return `Compiled by AI from ${sources.length} sources`;
}

/** The line under a story in a list that says AI compiled its article. */
export function CompiledMark({
	className,
	compiled,
}: {
	className?: string;
	compiled: Pick<NewsCompiled, "sources">;
}) {
	return (
		<span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
			<Layers aria-hidden="true" className="size-3.5 shrink-0" />
			<span className="truncate">{compiledLabel(compiled)}</span>
		</span>
	);
}

function SourceLink({
	className,
	source,
}: {
	className?: string;
	source: Source;
}) {
	return (
		<a
			className={cn(
				"underline-offset-2 hover:text-foreground hover:underline",
				className
			)}
			href={withRef(source.url)}
			rel="noopener noreferrer"
			target="_blank"
		>
			{source.name}
		</a>
	);
}

/** A sentence, with the names of the reports it comes from after it. */
function Sentence({
	sentence,
	sources,
}: {
	sentence: NewsCompiledSentence;
	sources: readonly Source[];
}) {
	const named = sentence.sources.flatMap((place) => sources[place] ?? []);
	return (
		<>
			{sentence.text}{" "}
			<span className="text-[13px] text-foreground/60">
				(
				{named.map((source, index) => (
					<span key={source.url}>
						{index > 0 && ", "}
						<SourceLink source={source} />
					</span>
				))}
				){" "}
			</span>
		</>
	);
}

/**
 * The article Update Night's AI compiled from several reports of a story: it
 * says so first, names the reports behind every sentence, and lists them all.
 */
export function CompiledArticle({ compiled }: { compiled: NewsCompiled }) {
	const { paragraphs = [], sources } = compiled;
	if (paragraphs.length === 0 || sources.length === 0) {
		return null;
	}
	return (
		<section aria-labelledby="compiled-article" className="mt-6">
			<h2
				className="flex items-center gap-1.5 font-semibold text-[15px] text-foreground leading-5"
				id="compiled-article"
			>
				<Layers aria-hidden="true" className="size-4 shrink-0" />
				{compiledLabel(compiled)}
			</h2>
			<p className="mt-1 text-[13.5px] text-foreground/60 leading-relaxed">
				Our AI wrote this text from the reports below. It can make mistakes, so
				every sentence names the reports it comes from.
			</p>
			{paragraphs.map(({ sentences }) => (
				<p
					className="mt-4 text-[16.5px] text-foreground/80 leading-relaxed"
					key={sentences[0]?.text}
				>
					{sentences.map((sentence) => (
						<Sentence
							key={sentence.text}
							sentence={sentence}
							sources={sources}
						/>
					))}
				</p>
			))}
			<h3 className="mt-5 font-medium text-[14px] text-foreground/60 leading-5">
				Sources
			</h3>
			<ul className="mt-1.5 space-y-1.5 text-[14.5px] leading-5">
				{sources.map((source) => (
					<li className="flex min-w-0 items-center gap-0.5" key={source.url}>
						<SourceLink
							className="truncate font-medium text-foreground/75"
							source={source}
						/>
						<ArrowUpRight
							aria-hidden="true"
							className="size-3.5 shrink-0 text-foreground/55"
						/>
					</li>
				))}
			</ul>
		</section>
	);
}
