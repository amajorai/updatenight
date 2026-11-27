import { buttonVariants } from "@updatenight/ui/components/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminMobileNav } from "@/src/components/admin-sidebar";
import { getServerSession } from "@/src/lib/auth-server";
import { canAccessAdmin } from "./access";

export default async function AdminLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const session = await getServerSession();

	if (!session?.user) {
		redirect("/login");
	}

	const role = session.user.role ?? "user";

	if (!canAccessAdmin(role)) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<p className="mb-4 text-foreground/60 text-sm">
					Admin access required.
				</p>
				<Link className={buttonVariants({ variant: "default" })} href="/login">
					Sign in
				</Link>
			</div>
		);
	}

	return (
		<div className="mx-auto flex min-h-full w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-6">
			<AdminMobileNav />
			{children}
		</div>
	);
}
