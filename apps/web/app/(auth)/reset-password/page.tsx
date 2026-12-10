import { Suspense } from "react";

import ResetPasswordForm from "@/src/components/reset-password-form";
import { utilityPageMetadata } from "@/src/lib/seo/pages";

export const metadata = utilityPageMetadata(
	"Choose a password",
	"/reset-password"
);

export default function ResetPasswordPage() {
	return (
		<Suspense>
			<ResetPasswordForm />
		</Suspense>
	);
}
