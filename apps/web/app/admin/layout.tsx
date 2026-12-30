import { ADMIN_ROOT_CLASS } from "@updatenight/ui/components/admin/admin-page";
import { buttonVariants } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminMobileNav } from "@/src/components/admin-sidebar";
import { PageShell } from "@/src/components/page-shell";
import { TwoStepHost } from "@/src/components/two-step/two-step-host";
import { ADMIN_ADDRESS_HEADER } from "@/src/lib/admin-address";
import { adminReturnPath } from "@/src/lib/auth-return-path";
import { NO_INDEX } from "@/src/lib/site";
import { canAccessAdmin } from "./access";
import { WebAdminKitProvider } from "./admin-kit-provider";
import { AdminGate } from "./two-step-gate";
import { adminSession, pendingTwoStep } from "./viewer";

export const metadata: Metadata = { title: "Admin", robots: NO_INDEX };

export default async function AdminLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	// The pages check the same session before they load data (./viewer.ts).
	const session = await adminSession();

	if (!session?.user) {
		// A layout does not know its address; proxy.ts passes it on.
		const asked = (await headers()).get(ADMIN_ADDRESS_HEADER);
		redirect(`/login?redirect=${encodeURIComponent(adminReturnPath(asked))}`);
	}

	const role = session.user.role ?? "user";

	if (!canAccessAdmin(role)) {
		return (
			<PageShell>
				<EmptyState
					action={
						<Link className={buttonVariants({ size: "sm" })} href="/login">
							Sign in with another account
						</Link>
					}
					description="This area is for Update Night admins and moderators."
					title="Admin access required"
				/>
			</PageShell>
		);
	}

	// The set-up takes the place of the whole admin area until it is done.
	if (await pendingTwoStep()) {
		return (
			<>
				<AdminGate />
				<TwoStepHost />
			</>
		);
	}

	return (
		<div
			className={`mx-auto flex min-h-full w-full max-w-[1240px] flex-1 flex-col px-4 pt-5 pb-16 sm:px-8 sm:pt-10 lg:px-12 ${ADMIN_ROOT_CLASS}`}
			data-admin-root=""
		>
			<AdminMobileNav />
			<WebAdminKitProvider>{children}</WebAdminKitProvider>
			<TwoStepHost />
		</div>
	);
}
