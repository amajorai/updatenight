import Link from "next/link";
<<<<<<< HEAD
import { PAGE_FRAME } from "@/src/components/page-shell";
import { FOOTER_COLUMNS, FOOTER_LINK, HOME_HREF } from "@/src/lib/nav";
=======
import { footerColumns, HOME_HREF } from "@/src/lib/nav";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { SubscribeField } from "./newsletter/subscribe-field";
>>>>>>> 0a07be3e
import { RequestToolDialog } from "./request-tool-dialog";

const linkClass = FOOTER_LINK;

const pillClass =
	"inline-flex h-10 items-center gap-1.5 rounded-full px-4 font-medium text-[14px] outline-none transition focus-visible:ring-2 focus-visible:ring-ring";

/** The weekly digest signup, with a link to the past issues. */
function FooterDigest() {
	return (
		<div className="mt-8 max-w-md">
			<h2 className="font-medium text-[14.5px] text-foreground">
				The weekly digest
			</h2>
			<p className="mt-1 text-[13.5px] text-foreground/55 leading-relaxed">
				The best new tools and news, one short email a week.{" "}
				<Link className={`underline ${linkClass}`} href="/newsletter">
					Read past issues
				</Link>
			</p>
			<SubscribeField
				className="mx-0 mt-4"
				fieldClassName="bg-background"
				source="footer"
			/>
		</div>
	);
}

/**
 * The site footer: one soft panel with the sign-off line and the link lists.
 * The digest signup and the Newsletter link show only while the newsletter
 * is public.
 */
export default function Footer() {
	const newsletter = isNewsletterPublic();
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
						{newsletter && <FooterDigest />}
						<div className="mt-7 flex flex-wrap gap-2">
							<RequestToolDialog
								triggerClassName={`${pillClass} cursor-pointer bg-background text-foreground hover:bg-frame-hover`}
							/>
						</div>
					</div>
					<div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
						{footerColumns({ newsletter }).map((column) => (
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
