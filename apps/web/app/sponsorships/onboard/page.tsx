import { Suspense } from "react";
import { utilityPageMetadata } from "@/src/lib/seo/pages";
import { OnboardForm } from "./onboard-form";

export const metadata = utilityPageMetadata(
	"Sponsorship setup",
	"/sponsorships/onboard"
);

export default function OnboardPage() {
	return (
		<Suspense>
			<OnboardForm />
		</Suspense>
	);
}
