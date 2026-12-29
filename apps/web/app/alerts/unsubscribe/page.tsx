import { Suspense } from "react";
import { tokenPageMetadata } from "@/src/components/newsletter/token-page-metadata";
import { AlertUnsubscribeForm } from "./alert-unsubscribe-form";

export const metadata = tokenPageMetadata("Unsubscribe");

/** Where the link in a follow or reply mail leads; it works signed out. */
export default function AlertUnsubscribePage() {
	return (
		<Suspense>
			<AlertUnsubscribeForm />
		</Suspense>
	);
}
