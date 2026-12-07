import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NO_INDEX } from "@/src/lib/site";

/*
 * Development only. ".dev.tsx" is a page extension only under `next dev`
 * (see next.config.ts), so a production build has no /dev route and ships
 * none of the kit or its mock card data. The notFound() below is a second
 * guard in case the extension is ever turned on outside development.
 */
export const metadata: Metadata = { title: "UI kit", robots: NO_INDEX };

export default function DevLayout({ children }: { children: React.ReactNode }) {
	if (process.env.NODE_ENV !== "development") {
		notFound();
	}
	return children;
}
