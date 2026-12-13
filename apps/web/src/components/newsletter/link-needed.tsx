import type { ReactNode } from "react";
import { NewsletterNotice } from "./newsletter-notice";

const WHY =
	"This page takes its link out of the address bar once it has read it, so the link is not kept in your browser history. A reload or the back button opens the page without it.";

/**
 * What a page behind an email link shows when it is opened without a token.
 * That is a reload or the back button most of the time (link-token.ts), so
 * it is said as a plain fact with the next step, not as a broken link.
 * `next` says what holds from before and what to do now, for the one page.
 */
export function LinkNeeded({
	children,
	next,
}: {
	children?: ReactNode;
	next: string;
}) {
	return (
		<NewsletterNotice
			text={`${WHY} ${next}`}
			title="Open this page from your email"
		>
			{children}
		</NewsletterNotice>
	);
}
