import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { FOOTER_COLUMNS, HOME_HREF } from "@/src/lib/nav";
import { RequestToolDialog } from "./request-tool-dialog";

const NEWSLETTER_HREF = "https://updatenight.com/newsletter?ref=updatenight";

const linkClass =
	"rounded-sm outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

const pillClass =
	"inline-flex h-10 items-center gap-1.5 rounded-full px-4 font-medium text-[14px] outline-none transition focus-visible:ring-2 focus-visible:ring-ring";

/** The site footer: one soft panel with the sign-off line and the link lists. */
export default function Footer() {
	return (
		<footer className="mt-auto w-full px-3 pt-16 pb-3 sm:px-8 sm:pb-8">
			<div className="mx-auto w-full max-w-[1440px] rounded-3xl bg-frame px-6 py-10 sm:px-12 sm:py-14">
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
							The best AI tools,{" "}
							<em className="text-foreground/55 italic">sorted every night.</em>
						</p>
						<p className="mt-4 max-w-sm text-[14.5px] text-foreground/55 leading-relaxed">
							Tools, agent skills, MCP servers, components and news shared by
							the Update Night community.
						</p>
						<div className="mt-7 flex flex-wrap gap-2">
							<a
								className={`${pillClass} bg-foreground text-background hover:opacity-85`}
								href={NEWSLETTER_HREF}
								rel="noopener noreferrer"
								target="_blank"
							>
								Get the digest
								<ArrowUpRight aria-hidden="true" className="size-4" />
							</a>
							<RequestToolDialog
								triggerClassName={`${pillClass} cursor-pointer bg-background text-foreground hover:bg-frame-hover`}
							/>
						</div>
					</div>
					<div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
						{FOOTER_COLUMNS.map((column) => (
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
				<p className="mt-12 border-foreground/[0.08] border-t pt-5 text-[12.5px] text-foreground/45 tabular-nums">
					&copy; {new Date().getFullYear()} Update Night
				</p>
			</div>
		</footer>
	);
}
