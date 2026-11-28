import type { Metadata } from "next";
import { OrgSettingsClient } from "@/src/components/org-settings-client";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Organization settings",
};

export default function OrgSettingsPage() {
	return <OrgSettingsClient />;
}
