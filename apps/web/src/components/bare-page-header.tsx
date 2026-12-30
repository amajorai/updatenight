"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { HOME_HREF } from "@/src/lib/nav";
import { useInAuthDialog } from "./auth-dialog";
import { PageHeader } from "./page-header";

/**
 * The heading of a bare page (sign in, sign up, password, device code): the
 * logo, then the title. The page has no rail and no tab bar, so the logo is
 * the way back to the site. In the dialog the page is still there under it,
 * so the title stands alone, as the dialog's heading in the interface face.
 */
export function BarePageHeader({
	subtitle,
	title,
}: {
	subtitle?: ReactNode;
	title: ReactNode;
}) {
	if (useInAuthDialog()) {
		return (
			<div>
				<h2 className="font-medium text-2xl text-foreground leading-tight tracking-[-0.02em]">
					{title}
				</h2>
				{subtitle && (
					<p className="mt-2 text-balance text-[15px] text-foreground/60 leading-relaxed">
						{subtitle}
					</p>
				)}
			</div>
		);
	}
	return (
		<>
			<Link
				aria-label="Update Night home"
				// The drawing is narrower than its box, so the button sits a little
				// further left: the logo's edge then lines up with the title's.
				className="mb-4 -ml-[13px] flex size-12 items-center justify-center rounded-full outline-none transition-colors hover:bg-frame focus-visible:ring-2 focus-visible:ring-ring"
				href={HOME_HREF}
			>
				{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
				{/* biome-ignore lint/correctness/useImageSize: SVG logo scales via CSS */}
				<img alt="" className="size-8 invert dark:invert-0" src="/logo.svg" />
			</Link>
			<PageHeader subtitle={subtitle} title={title} />
		</>
	);
}
