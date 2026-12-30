"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { cn } from "@updatenight/ui/lib/utils";
import { List } from "lucide-react";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { PageShell } from "@/src/components/page-shell";
import { InsightPostList } from "./insight-post-list";

/**
 * The frame of Insights: the own posts on the left, what is open on the
 * right. Below 1024px the list is behind a button: a drawer on phones, a
 * dialog on a tablet.
 */
export function InsightsShell({ children }: { children: ReactNode }) {
	const pathname = usePathname();
	const [open, setOpen] = useState(false);
	const [wide, setWide] = useState(false);

	useEffect(() => {
		const query = window.matchMedia("(min-width: 1024px)");
		const update = () => setWide(query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);

	// Picking a post closes the list over it.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the path is the trigger
	useEffect(() => {
		setOpen(false);
	}, [pathname]);

	return (
		<PageShell>
			<div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-10">
				<aside aria-label="Your posts" className="hidden lg:block">
					<div className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:p-0.5">
						{wide && <InsightPostList />}
					</div>
				</aside>
				<div className="min-w-0">
					<button
						className={cn(SECONDARY_ACTION, "mb-5 min-h-11 lg:hidden")}
						onClick={() => setOpen(true)}
						type="button"
					>
						<List aria-hidden="true" className="size-4" />
						Your posts
					</button>
					{children}
				</div>
			</div>
			<Credenza onOpenChange={setOpen} open={open}>
				<CredenzaContent className="gap-4 sm:max-h-[calc(100dvh-4rem)] sm:max-w-md sm:overflow-y-auto">
					<CredenzaHeader>
						<CredenzaTitle>Your posts</CredenzaTitle>
						<CredenzaDescription className="sr-only">
							Pick a post to see its insights.
						</CredenzaDescription>
					</CredenzaHeader>
					<InsightPostList />
				</CredenzaContent>
			</Credenza>
		</PageShell>
	);
}
