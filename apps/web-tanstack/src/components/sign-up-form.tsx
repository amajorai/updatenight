import { Link, useSearch } from "@tanstack/react-router";
import { getSafeRedirectPath } from "@updatenight/auth/redirect";
import { safeRedirect } from "@updatenight/config/security";
import { SignUpFormView } from "@updatenight/ui/components/sign-up-form-view";
import { emailAuthCallbacks } from "@updatenight/ui/lib/email-auth-callbacks";
import { sileoNotifier } from "@updatenight/ui/lib/sileo-notifier";
import { authClient } from "@/lib/auth-client";
import { PageHeader } from "./page-header";

/** TanStack signup form: shared view with live field checks, Better Auth calls and sileo toasts. */
export default function SignUpForm() {
	const { redirect } = useSearch({ from: "/signup" });
	const { isPending } = authClient.useSession();

	return (
		<SignUpFormView
			header={<PageHeader subtitle="Join Update Night" title="Create Account" />}
			onSubmit={(value) =>
				authClient.signUp.email(
					value,
					emailAuthCallbacks({
						notify: sileoNotifier,
						returnPath: getSafeRedirectPath(safeRedirect(redirect)),
						successMessage: "Sign up successful",
					})
				)
			}
			pending={isPending}
			renderSwitchLink={(props) => (
				<Link search={{ redirect }} to="/login" {...props} />
			)}
			validateOn="change"
		/>
	);
}
