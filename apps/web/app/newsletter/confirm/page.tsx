import { Suspense } from "react";
import { tokenPageMetadata } from "@/src/components/newsletter/token-page-metadata";
import {
	newsletterPageMetadata,
	requireNewsletterPublic,
} from "@/src/lib/newsletter-public";
import { ConfirmForm } from "./confirm-form";

export const generateMetadata = newsletterPageMetadata(() =>
	tokenPageMetadata("Confirm your subscription")
);

// The server render never confirms: mail scanners open links. The client
// form posts once the page is visible in a real browser tab.
export default function NewsletterConfirmPage() {
	requireNewsletterPublic();
	return (
		<Suspense>
			<ConfirmForm />
		</Suspense>
	);
}
