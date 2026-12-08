import { Suspense } from "react";
import { tokenPageMetadata } from "@/src/components/newsletter/token-page-metadata";
import { UnsubscribeForm } from "./unsubscribe-form";

export const metadata = tokenPageMetadata("Unsubscribe");

export default function NewsletterUnsubscribePage() {
	return (
		<Suspense>
			<UnsubscribeForm />
		</Suspense>
	);
}
