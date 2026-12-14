import type { Metadata } from "next";
import { Suspense } from "react";
import { OrgSettingsClient } from "@/src/components/org-settings-client";
import { PUBLISHER_SETTINGS_NAME } from "@/src/lib/names";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: PUBLISHER_SETTINGS_NAME,
};

export default function OrgSettingsPage() {
	// The open tab is read from the address, which needs a Suspense boundary.
	return (
		<Suspense fallback={null}>
			<OrgSettingsClient />
		</Suspense>
	);
}
