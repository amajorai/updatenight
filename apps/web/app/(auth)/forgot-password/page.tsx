import { Suspense } from "react";

import ForgotPasswordForm from "@/src/components/forgot-password-form";
import { utilityPageMetadata } from "@/src/lib/seo/pages";

export const metadata = utilityPageMetadata(
	"Forgot password",
	"/forgot-password"
);

export default function ForgotPasswordPage() {
	return (
		<Suspense>
			<ForgotPasswordForm />
		</Suspense>
	);
}
