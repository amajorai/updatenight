import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import type { Answer } from "@/src/lib/seo/landings";

/** The small parts the landing pages share. */

/** A row of pills that scrolls sideways on a phone and wraps from there. */
export const PILL_ROW =
	"-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0";

export const SMALL_PILL = "h-8 px-3.5 text-[13px]";

export const COUNT_LINE = "text-[13.5px] text-foreground/60 tabular-nums";

/** The way back up, above the heading. */
export function Breadcrumbs({
	items,
}: {
	items: {
		href?: string;
		name: string;
		/** Load the page as a whole: /tools/<word> would open as a tool sheet. */
		plain?: boolean;
	}[];
}) {
	return (
		<nav aria-label="Breadcrumb" className="text-[13.5px] text-foreground/60">
			<ol className="flex flex-wrap items-center gap-1">
				{items.map((item, index) => {
					const Anchor = item.plain ? "a" : Link;
					return (
						<li className="flex min-w-0 items-center gap-1" key={item.name}>
							{index > 0 && (
								<ChevronRight
									aria-hidden="true"
									className="size-3.5 shrink-0 text-foreground/30"
								/>
							)}
							{item.href ? (
								<Anchor
									className="truncate transition-colors hover:text-foreground"
									href={item.href}
								>
									{item.name}
								</Anchor>
							) : (
								<span
									aria-current="page"
									className="truncate text-foreground/70"
								>
									{item.name}
								</span>
							)}
						</li>
					);
				})}
			</ol>
		</nav>
	);
}

/** Questions with their answers, all of them open, so nothing is hidden. */
export function Answers({
	answers,
	title,
}: {
	answers: readonly Answer[];
	title: string;
}) {
	if (answers.length === 0) {
		return null;
	}
	return (
		<section className="mt-14">
			<h2 className={SECTION_TITLE}>{title}</h2>
			<dl className="mt-3 grid gap-x-10 gap-y-6 rounded-2xl bg-frame p-5 sm:grid-cols-2 sm:p-6">
				{answers.map(({ answer, question }) => (
					<div key={question}>
						<dt className="font-medium text-[14.5px] text-foreground">
							{question}
						</dt>
						<dd className="mt-1 text-[14px] text-foreground/60 leading-relaxed">
							{answer}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
