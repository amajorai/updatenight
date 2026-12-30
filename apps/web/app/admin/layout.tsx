import { ADMIN_ROOT_CLASS } from "@updatenight/ui/components/admin/admin-page";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminMobileNav } from "@/src/components/admin-sidebar";
import { TwoStepHost } from "@/src/components/two-step/two-step-host";
import { NO_INDEX } from "@/src/lib/site";
import { canAccessAdmin } from "./access";
import { WebAdminKitProvider } from "./admin-kit-provider";
import { NoAdminAccess } from "./no-access";
import { AdminGate } from "./two-step-gate";
import { adminSession, askedAdminPage, pendingTwoStep } from "./viewer";

export const metadata: Metadata = { title: "Admin", robots: NO_INDEX };

export default async function AdminLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	// The pages check the same session before they load data (./viewer.ts).
	const session = await adminSession();

	if (!session?.user) {
		redirect(`/login?redirect=${encodeURIComponent(await askedAdminPage())}`);
	}

	const role = session.user.role ?? "user";

	if (!canAccessAdmin(role)) {
		return <NoAdminAccess />;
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
