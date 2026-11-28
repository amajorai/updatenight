import type { Metadata } from "next";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = { robots: NO_INDEX };

export default function LibraryLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return <>{children}</>;
}
