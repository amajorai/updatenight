import type { Metadata } from "next";
import { Suspense } from "react";

import SignUpForm from "@/src/components/sign-up-form";

export const metadata: Metadata = {
	title: "Sign Up",
};

export default function SignUpPage() {
	return (
		<Suspense>
			<SignUpForm />
		</Suspense>
	);
}
