import Link from "next/link";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { PAGE_FRAME } from "@/src/components/page-shell";
import { visibleColumns } from "@/src/lib/community-sections";
import { FOOTER_LINK, HOME_HREF, siteFooterColumns } from "@/src/lib/nav";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { SHORT_SHA } from "@/src/lib/trace/build-info";
import { PRIVACY_PATH, TERMS_PATH } from "./legal/legal-meta";
import { SubscribeField } from "./newsletter/subscribe-field";
import { RequestToolDialog } from "./request-tool-dialog";

const linkClass = FOOTER_LINK;

/**
 * The weekly digest signup, with a link to the past issues. It makes way on a
 * page that has the signup in its own text (newsletter/digest-block.tsx).
 */
function FooterDigest() {
	return (
		<div className="mt-8 max-w-md [body:has([data-digest-block])_&]:hidden">
			<h2 className="font-medium text-[14.5px] text-foreground">
				The weekly digest
			</h2>
			<p className="mt-1 text-[13.5px] text-foreground/60 leading-relaxed">
				The best new tools and news, one short email a week.{" "}
				<Link className={`underline ${linkClass}`} href="/newsletter">
					Read past issues
				</Link>
			</p>
			<SubscribeField
				className="mx-0 mt-4"
				fieldClassName="bg-frame"
				source="footer"
			/>
		</div>
	);
}

/**
 * The site footer: plain full-width section on the page background.
 * Community sections show only while open (src/lib/community-sections.ts).
 * The digest signup and the Newsletter link show only while the newsletter
 * is public.
 */
export default function Footer({
	communityOpen = [],
}: {
	/** The list pages of the community sections with enough real entries. */
	communityOpen?: readonly string[];
}) {
	const newsletter = isNewsletterPublic();
	const columns = visibleColumns(
		siteFooterColumns({ newsletter }),
		communityOpen
	);
	return (
		<footer className={`${PAGE_FRAME} mt-auto pt-16 pb-8 sm:pb-12`}>
			<div className="w-full border-foreground/[0.08] border-t pt-12 sm:pt-14">
				<div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
					<div>
						<Link
							aria-label="Update Night home"
							className={`inline-flex ${linkClass}`}
							href={HOME_HREF}
						>
							{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
							<img
								alt="Update Night"
								className="h-5 w-auto invert dark:invert-0"
								height={20}
								src="/logo.svg"
								width={20}
							/>
						</Link>
						<p className="mt-6 max-w-md font-display text-[36px] text-foreground leading-none tracking-[-0.01em] sm:text-[48px]">
							The social network{" "}
							<span className="whitespace-nowrap text-foreground/60">
								for builders.
							</span>
						</p>
						<p className="mt-4 max-w-sm text-balance text-[14.5px] text-foreground/60 leading-relaxed">
							Show what you're building. See what others ship.
						</p>
						{newsletter && <FooterDigest />}
						<div className="mt-7 flex flex-wrap gap-2">
							<RequestToolDialog
								triggerClassName={`${PRIMARY_ACTION} cursor-pointer`}
							/>
						</div>
					</div>
					<div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
						{columns.map((column) => (
							<nav aria-label={column.title} key={column.title}>
								<h2 className="text-[12.5px] text-foreground/60 uppercase tracking-[0.12em]">
									{column.title}
								</h2>
								<ul className="mt-4 flex flex-col gap-2.5 text-[14.5px] text-foreground/75">
									{column.items.map((item) => (
										<li key={item.href}>
											{"external" in item && item.external ? (
												<a
													className={linkClass}
													href={item.href}
													rel="noopener noreferrer"
													target="_blank"
												>
													{item.label}
												</a>
											) : (
												<Link className={linkClass} href={item.href}>
													{item.label}
												</Link>
											)}
										</li>
									))}
								</ul>
							</nav>
						))}
					</div>
				</div>
				{/* Below lg the round Ask button stands at the right of this line. */}
				<div className="mt-14 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-[12.5px] text-foreground/60 tabular-nums max-lg:pr-16">
					<div className="flex flex-wrap items-center gap-x-5 gap-y-1">
						<p>&copy; {new Date().getFullYear()} Update Night</p>
						<nav aria-label="Legal" className="flex gap-x-5">
							<Link className={linkClass} href={TERMS_PATH}>
								Terms
							</Link>
							<Link className={linkClass} href={PRIVACY_PATH}>
								Privacy
							</Link>
						</nav>
					</div>
					{/* The build that is live, to quote in a bug report (/version.json). */}
					{SHORT_SHA && (
						<p>
							Build <span className="font-mono">{SHORT_SHA}</span>
						</p>
					)}
				</div>
			</div>
		</footer>
	);
}
