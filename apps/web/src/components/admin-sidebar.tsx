"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { TabIcon } from "@/src/components/tab-icon";
import { useAdminMailEnabled } from "@/src/lib/admin-mail/use-admin-mail-enabled";
import {
	ADMIN_HOME_TAB,
	ADMIN_TABS,
	type AdminTab,
	adminMoreGroups,
	isAdminActive,
	visibleAdminGroups,
} from "@/src/lib/admin-nav";
import { useAdminSocialsEnabled } from "@/src/lib/admin-socials/use-admin-socials-enabled";
import { TAB_HOME, TAB_ITEM } from "@/src/lib/nav";

export default function AdminSidebar() {
	const pathname = usePathname();
	const inAdmin = pathname.startsWith("/admin");
	const mailEnabled = useAdminMailEnabled(inAdmin);
	const socialsEnabled = useAdminSocialsEnabled(inAdmin);

	if (!inAdmin) {
		return null;
	}

	// Kinde's main nav: large plain words, no icons; quiet group names.
	return (
		<aside className="hidden w-64 shrink-0 flex-col overflow-y-auto px-3 pt-18 pb-5 md:flex">
			<nav aria-label="Admin" className="flex flex-col gap-4">
				{visibleAdminGroups(mailEnabled, socialsEnabled).map((group) => (
					<div className="flex flex-col" key={group.label ?? "overview"}>
						{group.label && (
							<span className="px-3 pb-1 text-[13px] text-foreground/45">
								{group.label}
							</span>
						)}
						{group.links.map(({ label, href }) => (
							<Link
								aria-current={
									isAdminActive(pathname, href) ? "page" : undefined
								}
								className="flex h-10 items-center rounded-xl px-3 text-[19px] text-foreground tracking-[-0.01em] outline-none transition-colors hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-foreground/[0.06] aria-[current=page]:font-medium"
								href={href}
								key={href}
							>
								{label}
							</Link>
						))}
					</div>
				))}
			</nav>
			<Link
				className="mt-auto flex h-10 shrink-0 items-center rounded-xl px-3 text-[17px] text-foreground/55 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				href="/"
			>
				Back to Update Night
			</Link>
		</aside>
	);
}

const SHEET_ROW =
	"flex min-h-12 items-center rounded-2xl px-3 py-2.5 text-[17px] text-foreground tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:bg-frame aria-[current=page]:bg-frame aria-[current=page]:font-semibold";

function AdminTabLink({
	pathname,
	tab: { href, icon, label },
}: {
	pathname: string;
	tab: AdminTab;
}) {
	const active = isAdminActive(pathname, href);
	return (
		<Link
			aria-current={active ? "page" : undefined}
			className={TAB_ITEM}
			href={href}
		>
			<TabIcon active={active} icon={icon} />
			<span className="font-medium text-[10px]">{label}</span>
		</Link>
	);
}

/** The More tab: a drawer from the foot of the screen with every other section. */
function AdminMoreSheet({ pathname }: { pathname: string }) {
	const [open, setOpen] = useState(false);
	const groups = adminMoreGroups(
		useAdminMailEnabled(true),
		useAdminSocialsEnabled(true)
	);
	const active =
		open ||
		groups.some((group) =>
			group.links.some((link) => isAdminActive(pathname, link.href))
		);

	// A link of the drawer closes it once it has gone to its page.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes, whatever it is
	useEffect(() => {
		setOpen(false);
	}, [pathname]);

	return (
		<>
			<button
				aria-expanded={open}
				aria-haspopup="dialog"
				className={TAB_ITEM}
				data-active={active}
				onClick={() => setOpen(true)}
				type="button"
			>
				<TabIcon active={active} icon={Ellipsis} />
				<span className="font-medium text-[10px]">More</span>
			</button>
			<Credenza onOpenChange={setOpen} open={open}>
				<CredenzaContent side="bottom">
					<CredenzaHeader className="px-6 pt-6 pb-3">
						<CredenzaTitle className="text-[19px]">Admin</CredenzaTitle>
						<CredenzaDescription>
							Every other admin section.
						</CredenzaDescription>
					</CredenzaHeader>
					<nav
						aria-label="More admin sections"
						className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-5 max-sm:-mx-3 max-sm:overflow-visible max-sm:p-0"
					>
						{groups.map((group) => (
							<section className="pt-4 first:pt-0" key={group.label}>
								<h3 className="px-3 pb-1 text-[13px] text-foreground/45">
									{group.label}
								</h3>
								{group.links.map(({ label, href }) => (
									<Link
										aria-current={
											isAdminActive(pathname, href) ? "page" : undefined
										}
										className={SHEET_ROW}
										href={href}
										key={href}
									>
										{label}
									</Link>
								))}
							</section>
						))}
						<Link className={`${SHEET_ROW} mt-4 text-foreground/55`} href="/">
							Back to Update Night
						</Link>
					</nav>
				</CredenzaContent>
			</Credenza>
		</>
	);
}

/**
 * The admin's tab bar on phones (under md, where the sidebar is hidden), in
 * the look of the site's bar: it floats over the page, which fades out under
 * it, with Overview as the round button raised over the middle, two tabs on
 * each side, and More for every other section.
 */
export function AdminMobileNav() {
	const pathname = usePathname() ?? "/admin";
	const [left, right] = [ADMIN_TABS.slice(0, 2), ADMIN_TABS.slice(2)];
	const home = isAdminActive(pathname, ADMIN_HOME_TAB.href);
	const HomeIcon = ADMIN_HOME_TAB.icon;

	return (
		<nav
			aria-label="Admin sections"
			className="pointer-events-none fixed inset-x-0 bottom-0 z-40 md:hidden"
		>
			<div
				aria-hidden="true"
				className="absolute inset-x-0 -top-8 bottom-0 bg-[linear-gradient(to_top,var(--background)_62%,transparent)]"
			/>
			<div
				className="pointer-events-auto relative mx-auto grid max-w-xl grid-cols-5 items-center px-4 pt-3"
				style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}
			>
				{left.map((tab) => (
					<AdminTabLink key={tab.href} pathname={pathname} tab={tab} />
				))}

				{/* Room for the raised Overview button. */}
				<div aria-hidden="true" />

				{right.map((tab) => (
					<AdminTabLink key={tab.href} pathname={pathname} tab={tab} />
				))}
				<AdminMoreSheet pathname={pathname} />

				<Link
					aria-current={home ? "page" : undefined}
					aria-label={ADMIN_HOME_TAB.label}
					className={TAB_HOME}
					href={ADMIN_HOME_TAB.href}
				>
					<HomeIcon
						aria-hidden="true"
						className="size-6"
						data-stroke="kept"
						strokeWidth={home ? 2.2 : 2}
					/>
				</Link>
			</div>
		</nav>
	);
}
