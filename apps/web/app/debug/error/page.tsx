import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { debugErrorPageOn } from "./switch";
import { ThrowAfterMount } from "./throw-after-mount";

// A test-only page that breaks on purpose, to see the error screen and its
// error id on a real build. Off unless the server runs with
// UN_DEBUG_ERROR_PAGE=1; without it the page is a plain 404.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
	robots: { index: false, follow: false },
	title: "Error test",
};

export default function DebugErrorPage() {
	if (!debugErrorPageOn()) {
		notFound();
	}
	return <ThrowAfterMount />;
}
