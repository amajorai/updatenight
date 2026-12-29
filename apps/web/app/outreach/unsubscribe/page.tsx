import { Suspense } from "react";
import { tokenPageMetadata } from "@/src/components/newsletter/token-page-metadata";
import { OutreachUnsubscribeForm } from "./outreach-unsubscribe-form";

export const metadata = tokenPageMetadata("Unsubscribe");

/** Where the opt-out link of an outreach mail leads; it works signed out. */
export default function OutreachUnsubscribePage() {
	return (
		<Suspense>
			<OutreachUnsubscribeForm />
		</Suspense>
	);
}
