import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

import { TanstackAdminKitProvider } from "@/components/admin/admin-kit-provider";
import { authMiddleware } from "@/middleware/auth";
import { buttonVariants } from "@updatenight/ui/components/button";

const checkAdmin = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		const session = context.session;
		if (!session) return { isAdmin: false };
		const role = (session.user as { role?: string }).role ?? "user";
		return { isAdmin: role === "admin" || role === "editor" };
	});

export const Route = createFileRoute("/admin")({
	loader: () => checkAdmin(),
	component: AdminLayout,
});

function AdminLayout() {
	const loaderData = Route.useLoaderData();
	const isAdmin = loaderData?.isAdmin ?? false;

	if (!isAdmin) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<p className="mb-4 text-sm text-foreground/60">
					Admin access required.
				</p>
				<Link
					className={buttonVariants({ variant: "default" })}
					search={{ redirect: "/admin" }}
					to="/login"
				>
					Sign in
				</Link>
			</div>
		);
	}

	return (
		<div className="mx-auto w-full max-w-7xl px-6 py-6">
			<TanstackAdminKitProvider>
				<Outlet />
			</TanstackAdminKitProvider>
		</div>
	);
}
