import { Suspense } from "react";
import { ConfirmEmailForm } from "@/src/components/confirm-email/confirm-email-form";
import { tokenPageMetadata } from "@/src/components/newsletter/token-page-metadata";

export const metadata = tokenPageMetadata("Confirm your email");

// The page the confirmation mail opens. Opening it changes nothing: mail
// scanners open links. Only its button confirms.
export default function ConfirmEmailPage() {
	return (
		<Suspense>
			<ConfirmEmailForm />
		</Suspense>
	);
}
