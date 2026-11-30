import type { Metadata } from "next";
import { Suspense } from "react";
import { NO_INDEX } from "@/src/lib/site";
import { DealSubmitForm } from "./deal-submit-form";

// A personal page behind a signed link: never indexed, and no address of
// it (the link holds the token) is passed on to other sites.
export const metadata: Metadata = {
	title: "List your deal",
	robots: NO_INDEX,
	referrer: "no-referrer",
};

export default function DealSubmitPage() {
	return (
		<Suspense>
			<DealSubmitForm />
		</Suspense>
	);
}
