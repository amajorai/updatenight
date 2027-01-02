import type { SocialProviderId } from "@updatenight/auth/social-providers";
import { cn } from "@updatenight/ui/lib/utils";
import type { SocialSignInProps } from "@/src/hooks/use-social-sign-in";
import { GitHubSignInButton } from "./github-sign-in-button";
import { GoogleSignInButton } from "./google-sign-in-button";

/**
 * The one-tap ways in, above the email form. Each shows only when the server
 * registers it, so none ends in "Provider not found"; two share one row.
 */
export function SocialSignIn({
	providers,
	...props
}: Omit<SocialSignInProps, "short"> & {
	/** What the server registers (use-sign-in-provider.ts). */
	providers: readonly SocialProviderId[];
}) {
	const github = providers.includes("github");
	const google = providers.includes("google");
	const both = github && google;
	return (
		<div className={cn("grid gap-3", both && "grid-cols-2")}>
			{github && <GitHubSignInButton {...props} short={both} />}
			{google && <GoogleSignInButton {...props} short={both} />}
		</div>
	);
}
