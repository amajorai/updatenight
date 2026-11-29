import type { Metadata } from "next";
import { Suspense } from "react";
import { NO_INDEX } from "@/src/lib/site";
import { UnsubscribeForm } from "./unsubscribe-form";

// A personal page behind a signed link: never indexed, and its address
// (the link holds the token) is not passed on to other sites.
export const metadata: Metadata = {
	title: "Unsubscribe",
	robots: NO_INDEX,
	referrer: "no-referrer",
};

export default function DealUnsubscribePage() {
	return (
		<Suspense>
			<UnsubscribeForm />
		</Suspense>
	);
}
