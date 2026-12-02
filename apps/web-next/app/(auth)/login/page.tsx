import type { Metadata } from "next";

import SignInForm from "@/src/components/sign-in-form";

export const metadata: Metadata = {
	title: "Login",
};

export default function LoginPage() {
	return <SignInForm />;
}
