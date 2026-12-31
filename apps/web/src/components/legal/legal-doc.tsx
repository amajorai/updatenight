import Link from "next/link";
import type { ReactNode } from "react";
import { PageShell } from "@/src/components/page-shell";
import { LEGAL_EMAIL, LEGAL_UPDATED, LEGAL_UPDATED_ISO } from "./legal-meta";

export interface LegalSection {
	body: ReactNode;
	/** Anchor of the section, so other pages can link to it. */
	id: string;
	title: string;
}

const LINK =
	"font-medium text-foreground underline underline-offset-2 hover:no-underline";

/** A link inside the legal text: a site path or a mailto address. */
export function LegalLink({
	children,
	href,
}: {
	children: ReactNode;
	href: string;
}) {
	if (href.startsWith("/")) {
		return (
			<Link className={LINK} href={href}>
				{children}
			</Link>
		);
	}
	return (
		<a className={LINK} href={href}>
			{children}
		</a>
	);
}

/** The contact address as a mail link. */
export function MailLink() {
	return <LegalLink href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</LegalLink>;
}

/** A plain paragraph of the legal text. */
export function P({ children }: { children: ReactNode }) {
	return <p className="mt-3 first:mt-0">{children}</p>;
}

/** A disclaimer or liability paragraph, in capitals as the law expects. */
export function Caps({ children }: { children: ReactNode }) {
	return (
		<p className="mt-3 text-[14px] text-foreground/80 uppercase tracking-[0.01em] first:mt-0">
			{children}
		</p>
	);
}

/** A bullet list of the legal text. */
export function List({ items }: { items: readonly ReactNode[] }) {
	return (
		<ul className="mt-3 list-disc space-y-1.5 pl-5 marker:text-foreground/35">
			{items.map((item, i) => (
				// The lists are fixed text and never reorder.
				// biome-ignore lint/suspicious/noArrayIndexKey: static list
				<li key={i}>{item}</li>
			))}
		</ul>
	);
}

/** A table of the privacy policy: a head row and text cells. */
export function Table({
	caption,
	head,
	rows,
}: {
	caption: string;
	head: readonly string[];
	rows: readonly (readonly ReactNode[])[];
}) {
	return (
		<div className="mt-4 rounded-2xl bg-frame">
			{/* The card stays still; the table scrolls (and fades) inside it. */}
			<section
				aria-label={caption}
				className="overflow-x-auto rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard reader scrolls the wide table; Safari gives a scrolling box no focus by itself
				tabIndex={0}
			>
				<table className="w-full min-w-[560px] border-collapse text-left text-[14px]">
					<caption className="sr-only">{caption}</caption>
					<thead>
						<tr>
							{head.map((cell) => (
								<th
									className="px-4 pt-3.5 pb-2.5 font-medium text-[12.5px] text-foreground/60 uppercase tracking-[0.08em]"
									key={cell}
									scope="col"
								>
									{cell}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map((row, r) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: static rows
							<tr className="border-foreground/8 border-t align-top" key={r}>
								{row.map((cell, c) => (
									<td
										className="px-4 py-3 text-foreground/75 leading-relaxed first:font-medium first:text-foreground"
										// biome-ignore lint/suspicious/noArrayIndexKey: static cells
										key={c}
									>
										{cell}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</section>
		</div>
	);
}

/**
 * One legal page: the title, the dates, the intro, a numbered list of the
 * sections and the sections themselves. The numbers come from the order, so
 * a cross reference ("section 8") must follow the list it points into.
 */
export function LegalDoc({
	footer,
	intro,
	sections,
	title,
}: {
	footer?: ReactNode;
	intro: ReactNode;
	sections: readonly LegalSection[];
	title: string;
}) {
	return (
		<PageShell width="narrow">
			<article className="text-[15px] text-foreground/75 leading-relaxed">
				<header>
					<p className="font-medium text-foreground/60 text-xs uppercase tracking-wider">
						Legal
					</p>
					<h1 className="mt-3 font-display font-normal text-[44px] text-foreground leading-[0.95] tracking-[-0.02em] sm:text-[64px]">
						{title}
					</h1>
					<p className="mt-5 text-[13.5px] text-foreground/60">
						Last updated{" "}
						<time dateTime={LEGAL_UPDATED_ISO}>{LEGAL_UPDATED}</time>
					</p>
					<p className="mt-1 text-[13.5px] text-foreground/60">
						Effective date: {LEGAL_UPDATED}
					</p>
					<div className="mt-6">{intro}</div>
				</header>

				<nav
					aria-label="Contents"
					className="mt-8 rounded-2xl bg-frame px-5 py-4"
				>
					<h2 className="text-[12.5px] text-foreground/60 uppercase tracking-[0.12em]">
						Contents
					</h2>
					<ol className="mt-3 grid gap-x-6 gap-y-1.5 text-[14px] sm:grid-cols-2">
						{sections.map((section, i) => (
							<li key={section.id}>
								<a
									className="text-foreground/75 outline-none hover:text-foreground focus-visible:underline"
									href={`#${section.id}`}
								>
									<span className="mr-2 text-foreground/60 tabular-nums">
										{i + 1}.
									</span>
									{section.title}
								</a>
							</li>
						))}
					</ol>
				</nav>

				{sections.map((section, i) => (
					<section
						aria-labelledby={`${section.id}-title`}
						className="mt-10 scroll-mt-24"
						id={section.id}
						key={section.id}
					>
						<h2
							className="font-medium text-[19px] text-foreground tracking-[-0.01em]"
							id={`${section.id}-title`}
						>
							<span className="mr-2 text-foreground/60 tabular-nums">
								{i + 1}.
							</span>
							{section.title}
						</h2>
						<div className="mt-3">{section.body}</div>
					</section>
				))}

				{footer && (
					<div className="mt-12 border-foreground/10 border-t pt-6 text-[14px]">
						{footer}
					</div>
				)}
			</article>
		</PageShell>
	);
}
