import { Suspense } from "react";
import { tokenPageMetadata } from "@/src/components/newsletter/token-page-metadata";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { UnsubscribeForm } from "./unsubscribe-form";

export const metadata = tokenPageMetadata("Unsubscribe");

// Served whether or not the newsletter is public: an unsubscribe link must
// always work. The ways back to the digest point at the settings and
// signup pages, so they are shown only while those pages are served.
export default function NewsletterUnsubscribePage() {
	return (
		<Suspense>
			<UnsubscribeForm wayBack={isNewsletterPublic()} />
		</Suspense>
	);
}
