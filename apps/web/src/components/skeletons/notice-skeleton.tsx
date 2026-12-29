"use client";

import { Card, CardContent } from "@updatenight/ui/components/card";
import type { ReactNode } from "react";
import { PageShell } from "@/src/components/page-shell";
import { ContentSkeleton } from "./content-skeleton";

/**
 * The one card of a page behind an email link while the link is checked: a
 * title, two lines and one wide button. `children` is the sample of anything
 * between the lines and the button.
 */
export function NoticeSkeleton({
	children,
	label,
}: {
	children?: ReactNode;
	label: string;
}) {
	return (
		<PageShell className="max-w-lg" width="narrow">
			<Card>
				<CardContent>
					<ContentSkeleton label={label}>
						<p className="font-medium text-base">Title of the notice</p>
						<p className="mt-1.5 mb-6 text-sm">
							A line that says who this page is about and what the button under
							it does for them.
						</p>
						{children}
						<div className="h-9 w-full rounded-full bg-frame" />
					</ContentSkeleton>
				</CardContent>
			</Card>
		</PageShell>
	);
}
