import type { Metadata } from "next";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	title: "Connect a device",
	robots: NO_INDEX,
};

export default function DeviceLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return children;
}
