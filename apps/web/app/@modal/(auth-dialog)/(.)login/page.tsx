import { Suspense } from "react";

import SignInForm from "@/src/components/sign-in-form";
import { redirectIfSignedIn } from "@/src/lib/redirect-if-signed-in";

/** /login opened from a link in the app: the login form in the dialog. */
export default async function InterceptedSignInFormPage({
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
