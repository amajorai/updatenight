import { LegalDoc } from "@/src/components/legal/legal-doc";
import { TERMS_UPDATED } from "@/src/components/legal/legal-meta";
import {
	TERMS_INTRO,
	TERMS_SECTIONS,
} from "@/src/components/legal/terms-content";
import { termsMetadata } from "@/src/lib/seo/pages";

export const metadata = termsMetadata;

export default function TermsPage() {
	return (
		<LegalDoc
			intro={TERMS_INTRO}
			sections={TERMS_SECTIONS}
			title="Terms of Service"
			updated={TERMS_UPDATED}
		/>
	);
}
