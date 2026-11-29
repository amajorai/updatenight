import type { Metadata } from "next";
import { NO_INDEX } from "@/src/lib/site";
import { OfflineClient } from "./offline-client";

export const metadata: Metadata = {
	title: "Offline",
	description: "Pages of Update Night that are saved on this device.",
	robots: NO_INDEX,
};

/**
 * The service worker keeps a copy of this page, fetched without cookies, and
 * shows it for every page that is not saved on the device. All of its content
 * is read in the browser, so the copy holds no visitor data.
 */
export default function OfflinePage() {
	return <OfflineClient />;
}
