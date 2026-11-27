import Link from "next/link";
import { FOOTER_COLUMNS, HOME_HREF } from "@/src/lib/nav";
import { RequestToolDialog } from "./request-tool-dialog";

const linkClass =
	"rounded-sm outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

export default function Footer() {
	return (
		<footer className="mt-auto w-full border-foreground/[0.06] border-t">
			<div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
				<div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
					<div className="col-span-2 sm:col-span-1">
						<Link
							aria-label="Update Night home"
							className={`inline-flex ${linkClass}`}
							href={HOME_HREF}
						>
							{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
							{/* biome-ignore lint/correctness/useImageSize: SVG logo scales via CSS */}
							<img
								alt="Update Night"
								className="h-4 w-auto invert dark:invert-0"
								src="/logo.svg"
							/>
						</Link>
						<p className="mt-3 max-w-56 text-muted-foreground text-xs leading-relaxed">
							AI tools, agent skills, MCP servers, components and news shared by
							the Update Night community.
						</p>
					</div>
					{FOOTER_COLUMNS.map((column) => (
						<nav aria-label={column.title} key={column.title}>
							<h2 className="font-medium text-foreground text-xs">
								{column.title}
							</h2>
							<ul className="mt-3 flex flex-col gap-2 text-muted-foreground text-xs">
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
								{column.title === "Company" && (
									<li>
										<RequestToolDialog />
									</li>
								)}
							</ul>
						</nav>
					))}
				</div>
				<p className="mt-8 text-muted-foreground/70 text-xs tabular-nums">
					&copy; {new Date().getFullYear()} Update Night
				</p>
			</div>
		</footer>
	);
}
