import type { Metadata } from "next";
import { Suspense } from "react";

import SignInForm from "@/src/components/sign-in-form";

export const metadata: Metadata = {
	title: "Login",
};

export default function LoginPage() {
	return (
		<Suspense>
			<SignInForm />
		</Suspense>
	);
}
