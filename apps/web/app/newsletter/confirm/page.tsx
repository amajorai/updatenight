import { Suspense } from "react";
import { tokenPageMetadata } from "@/src/components/newsletter/token-page-metadata";
import { ConfirmForm } from "./confirm-form";

export const metadata = tokenPageMetadata("Confirm your subscription");

// The server render never confirms: mail scanners open links. The client
// form posts once the page is visible in a real browser tab.
export default function NewsletterConfirmPage() {
	return (
		<Suspense>
			<ConfirmForm />
		</Suspense>
	);
}
