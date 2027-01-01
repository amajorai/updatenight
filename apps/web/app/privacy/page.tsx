import { LegalDoc } from "@/src/components/legal/legal-doc";
import { PRIVACY_UPDATED } from "@/src/components/legal/legal-meta";
import {
	PRIVACY_INTRO,
	PRIVACY_RELATED,
	PRIVACY_SECTIONS,
} from "@/src/components/legal/privacy-content";
import { privacyMetadata } from "@/src/lib/seo/pages";

export const metadata = privacyMetadata;

export default function PrivacyPage() {
	return (
		<LegalDoc
			footer={PRIVACY_RELATED}
			intro={PRIVACY_INTRO}
			sections={PRIVACY_SECTIONS}
			title="Privacy Policy"
			updated={PRIVACY_UPDATED}
		/>
	);
}
