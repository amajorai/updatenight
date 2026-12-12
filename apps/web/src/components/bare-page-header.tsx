import Link from "next/link";
import type { ReactNode } from "react";
import { HOME_HREF } from "@/src/lib/nav";
import { PageHeader } from "./page-header";

/**
 * The heading of a bare page (sign in, sign up, password, device code): the
 * logo, then the title. The page has no rail and no tab bar, so the logo is
 * the way back to the site.
 */
export function BarePageHeader({
	subtitle,
	title,
}: {
	subtitle?: ReactNode;
	title: ReactNode;
}) {
	return (
		<>
			<Link
				aria-label="Update Night home"
				// The drawing is narrower than its box, so the button sits a little
				// further left: the logo's edge then lines up with the title's.
				className="-ml-[13px] mb-4 flex size-12 items-center justify-center rounded-full outline-none transition-colors hover:bg-frame focus-visible:ring-2 focus-visible:ring-ring"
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
