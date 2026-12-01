import { Link, useSearch } from "@tanstack/react-router";
import { getSafeRedirectPath } from "@updatenight/auth/redirect";
import { safeRedirect } from "@updatenight/config/security";
import { SignInFormView } from "@updatenight/ui/components/sign-in-form-view";
import { emailAuthCallbacks } from "@updatenight/ui/lib/email-auth-callbacks";
import { sileoNotifier } from "@updatenight/ui/lib/sileo-notifier";
import { authClient } from "@/lib/auth-client";
import { PageHeader } from "./page-header";

/** TanStack login form: shared view with Better Auth calls and sileo toasts. */
export default function SignInForm() {
	const { redirect } = useSearch({ from: "/login" });
	const { isPending } = authClient.useSession();

	return (
		<SignInFormView
			header={
				<PageHeader subtitle="Sign in to your account" title="Welcome Back" />
			}
			onSubmit={(value) =>
				authClient.signIn.email(
					value,
					emailAuthCallbacks({
						notify: sileoNotifier,
						returnPath: getSafeRedirectPath(safeRedirect(redirect)),
						successMessage: "Sign in successful",
					})
				)
			}
			pending={isPending}
			renderSwitchLink={(props) => (
				<Link search={{ redirect }} to="/signup" {...props} />
			)}
		/>
	);
}
