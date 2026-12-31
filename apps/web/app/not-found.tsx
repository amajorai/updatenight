import { buttonVariants } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/src/components/page-shell";
import { PRIMARY_NAV, PUBLISHERS_NAV } from "@/src/lib/nav";

export const metadata: Metadata = {
	title: "Page not found",
	robots: { index: false },
};

const LINKS = [...PRIMARY_NAV, PUBLISHERS_NAV];

export default function NotFound() {
	return (
		<PageShell>
			<EmptyState
				action={
					<div className="flex w-full max-w-sm flex-col items-center gap-5">
						<form action="/search" className="flex w-full gap-2">
							<label className="sr-only" htmlFor="not-found-search">
								Search Update Night
							</label>
							<Input
								id="not-found-search"
								name="q"
								placeholder="Search the catalog"
								type="search"
							/>
							<button
								className={buttonVariants({ size: "default" })}
								type="submit"
							>
								Search
							</button>
						</form>
						<nav aria-label="Browse the catalog">
							<ul className="flex flex-wrap justify-center gap-2">
								{LINKS.map((item) => (
									<li key={item.href}>
										<Link
											className={buttonVariants({
												size: "sm",
												variant: "secondary",
											})}
											href={item.href}
										>
											{item.label}
										</Link>
									</li>
								))}
							</ul>
						</nav>
					</div>
				}
				description="This page does not exist or was moved. Search for it, or browse the catalog."
				headingLevel="h1"
				icon={<SearchX aria-hidden="true" className="size-5" />}
				title="Page not found"
			/>
		</PageShell>
	);
}
