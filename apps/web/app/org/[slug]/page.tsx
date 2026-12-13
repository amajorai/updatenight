import type { Metadata } from "next";
import { OrgSettingsClient } from "@/src/components/org-settings-client";
import { PUBLISHER_SETTINGS_NAME } from "@/src/lib/names";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: PUBLISHER_SETTINGS_NAME,
};

export default function OrgSettingsPage() {
	return <OrgSettingsClient />;
}
