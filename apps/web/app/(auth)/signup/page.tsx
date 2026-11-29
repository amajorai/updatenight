import { Suspense } from "react";

import SignUpForm from "@/src/components/sign-up-form";
import { utilityPageMetadata } from "@/src/lib/seo/pages";

export const metadata = utilityPageMetadata("Sign Up", "/signup");

export default function SignUpPage() {
	return (
		<Suspense>
			<SignUpForm />
		</Suspense>
	);
}
