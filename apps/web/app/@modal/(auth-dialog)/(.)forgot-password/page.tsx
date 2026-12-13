import { Suspense } from "react";

import ForgotPasswordForm from "@/src/components/forgot-password-form";

/** /forgot-password opened from a link in the app, in the dialog. */
export default function InterceptedForgotPasswordFormPage() {
	return (
		<Suspense>
			<ForgotPasswordForm />
		</Suspense>
	);
}
