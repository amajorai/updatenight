import type { Metadata } from "next";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = { title: "UI kit", robots: NO_INDEX };

export default function DevLayout({ children }: { children: React.ReactNode }) {
	return children;
}
