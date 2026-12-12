import { Suspense } from "react";

import SignInForm from "@/src/components/sign-in-form";
import { redirectIfSignedIn } from "@/src/lib/redirect-if-signed-in";
import { utilityPageMetadata } from "@/src/lib/seo/pages";

export const metadata = utilityPageMetadata("Sign in", "/login");

export default async function LoginPage({
	searchParams,
}: {
	searchParams: Promise<{ redirect?: string | string[] }>;
}) {
	await redirectIfSignedIn(searchParams);
	return (
		<Suspense>
			<SignInForm />
		</Suspense>
	);
}
