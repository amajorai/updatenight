import Link from "next/link";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { PAGE_FRAME } from "@/src/components/page-shell";
import { visibleColumns } from "@/src/lib/community-sections";
import { FOOTER_COLUMNS, FOOTER_LINK, HOME_HREF } from "@/src/lib/nav";
import { RequestToolDialog } from "./request-tool-dialog";

const linkClass = FOOTER_LINK;

/**
 * The site footer: one soft panel with the sign-off line and the link lists.
 * Community sections show only while open (src/lib/community-sections.ts).
 */
export default function Footer({
	communityOpen = [],
}: {
	/** The list pages of the community sections with enough real entries. */
	communityOpen?: readonly string[];
}) {
	const columns = visibleColumns(FOOTER_COLUMNS, communityOpen);
	return (
		<footer className={`${PAGE_FRAME} mt-auto pt-16 pb-3 sm:pb-8`}>
			<div className="w-full rounded-3xl bg-frame px-6 py-10 sm:px-12 sm:py-14">
				<div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
					<div>
						<Link
							aria-label="Update Night home"
							className={`inline-flex ${linkClass}`}
							href={HOME_HREF}
						>
							{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
							{/* biome-ignore lint/correctness/useImageSize: SVG logo scales via CSS */}
							<img
								alt="Update Night"
								className="h-5 w-auto invert dark:invert-0"
								src="/logo.svg"
							/>
						</Link>
						<p className="mt-6 max-w-md font-display text-[36px] text-foreground leading-none tracking-[-0.01em] sm:text-[48px]">
							The social network{" "}
							<span className="whitespace-nowrap text-foreground/55">
								for builders.
							</span>
						</p>
						<p className="mt-4 max-w-sm text-[14.5px] text-foreground/55 leading-relaxed">
							Show what you're building. See what others ship.
						</p>
						<div className="mt-7 flex flex-wrap gap-2">
							<RequestToolDialog
								triggerClassName={`${PRIMARY_ACTION} cursor-pointer`}
							/>
						</div>
					</div>
					<div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
						{columns.map((column) => (
							<nav aria-label={column.title} key={column.title}>
								<h2 className="text-[12.5px] text-foreground/45 uppercase tracking-[0.12em]">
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
				<p className="mt-14 text-[12.5px] text-foreground/45 tabular-nums">
					&copy; {new Date().getFullYear()} Update Night
				</p>
			</div>
		</footer>
	);
}
