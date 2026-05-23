import type { Metadata } from "next";
import { Suspense } from "react";
import { OnboardForm } from "./onboard-form";

export const metadata: Metadata = {
	title: "Sponsorship Setup — Update Night",
};

export default function OnboardPage() {
	return (
		<Suspense>
			<OnboardForm />
		</Suspense>
	);
}
