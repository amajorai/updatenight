import { buttonVariants } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { PageShell } from "@/src/components/page-shell";
import { SignInAgainButton } from "@/src/components/two-step/sign-in-again-button";
import { askedAdminPage } from "./viewer";

/** What a signed-in person without the admin role sees on an admin page. */
export async function NoAdminAccess() {
	return (
		<PageShell>
			<EmptyState
				action={
					<SignInAgainButton
						className={buttonVariants({ size: "sm" })}
						label="Sign in with another account"
						returnPath={await askedAdminPage()}
					/>
				}
				description="This area is for Update Night admins and moderators."
				title="Admin access required"
			/>
		</PageShell>
	);
}
