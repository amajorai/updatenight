import type { Metadata } from "next";
import { OrgSettingsClient } from "@/src/components/org-settings-client";

export const metadata: Metadata = {
	title: "Organization settings",
};

export default function OrgSettingsPage() {
	return <OrgSettingsClient />;
}
