import { type ReactNode, Suspense } from "react";
import { AuthDialog } from "@/src/components/auth-dialog";
import ForgotPasswordForm from "@/src/components/forgot-password-form";
import SignInForm from "@/src/components/sign-in-form";
import SignUpForm from "@/src/components/sign-up-form";

/** The forms that link to each other, so a switch needs no new page. */
const FORMS = {
	"forgot-password": (
		<Suspense>
			<ForgotPasswordForm />
		</Suspense>
	),
	login: (
		<Suspense>
			<SignInForm />
		</Suspense>
	),
	signup: (
		<Suspense>
			<SignUpForm />
		</Suspense>
	),
};

/**
 * Sign in, sign up and the password pages opened from a link in the app: one
 * dialog over the page, so moving between the forms keeps it open.
 */
export default function AuthDialogLayout({
	children,
}: {
	children: ReactNode;
}) {
	return <AuthDialog forms={FORMS}>{children}</AuthDialog>;
}
