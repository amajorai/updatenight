import { Suspense } from "react";
import { tokenPageMetadata } from "@/src/components/newsletter/token-page-metadata";
import { PreferencesForm } from "./preferences-form";

export const metadata = tokenPageMetadata("Email settings");

export default function NewsletterPreferencesPage() {
	return (
		<Suspense>
			<PreferencesForm />
		</Suspense>
	);
}
