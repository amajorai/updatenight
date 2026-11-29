import { Suspense } from "react";

import SignInForm from "@/src/components/sign-in-form";
import { utilityPageMetadata } from "@/src/lib/seo/pages";

export const metadata = utilityPageMetadata("Login", "/login");

export default function LoginPage() {
	return (
		<Suspense>
			<SignInForm />
		</Suspense>
	);
}
