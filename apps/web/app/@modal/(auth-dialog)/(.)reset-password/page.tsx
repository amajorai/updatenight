import { Suspense } from "react";

import ResetPasswordForm from "@/src/components/reset-password-form";

/** /reset-password opened from a link in the app, in the dialog. The emailed link loads the full page. */
export default function InterceptedResetPasswordFormPage() {
	return (
		<Suspense>
			<ResetPasswordForm />
		</Suspense>
	);
}
