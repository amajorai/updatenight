import { Suspense } from "react";
import { tokenPageMetadata } from "@/src/components/newsletter/token-page-metadata";
import {
	newsletterPageMetadata,
	requireNewsletterPublic,
} from "@/src/lib/newsletter-public";
import { PreferencesForm } from "./preferences-form";

export const generateMetadata = newsletterPageMetadata(() =>
	tokenPageMetadata("Email settings")
);

export default function NewsletterPreferencesPage() {
	requireNewsletterPublic();
	return (
		<Suspense>
			<PreferencesForm />
		</Suspense>
	);
}
