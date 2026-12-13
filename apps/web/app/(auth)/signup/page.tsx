import { Suspense } from "react";

import SignUpForm from "@/src/components/sign-up-form";
import { redirectIfSignedIn } from "@/src/lib/redirect-if-signed-in";
import { utilityPageMetadata } from "@/src/lib/seo/pages";

export const metadata = utilityPageMetadata("Create account", "/signup");

export default async function SignUpPage({
	searchParams,
}: {
	searchParams: Promise<{ redirect?: string | string[] }>;
}) {
	await redirectIfSignedIn(searchParams);
	return (
		<Suspense>
			<SignUpForm />
		</Suspense>
	);
}
