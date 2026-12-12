import { Suspense } from "react";

import SignUpForm from "@/src/components/sign-up-form";
import { redirectIfSignedIn } from "@/src/lib/redirect-if-signed-in";

/** /signup opened from a link in the app: the signup form in the dialog. */
export default async function InterceptedSignUpFormPage({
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
