"use client";

import type { AdminGridKit } from "@updatenight/ui/lib/admin/admin-grid";
import type { Notifier } from "@updatenight/ui/lib/notifier";
import {
	type ComponentType,
	createContext,
	type ReactNode,
	useContext,
} from "react";

export interface AdminLinkProps {
	children: ReactNode;
	className?: string;
	href: string;
}

export interface AdminPageHeaderProps {
	subtitle?: string;
	title: string;
}

/**
 * What the shared admin views take from the app they run in: its data grid,
 * its router link, its page heading and its toasts. Each app builds one kit
 * and provides it in its admin layout.
 */
export interface AdminKit {
	grid: AdminGridKit;
	Link: ComponentType<AdminLinkProps>;
	notify: Notifier;
	PageHeader: ComponentType<AdminPageHeaderProps>;
}

const AdminKitContext = createContext<AdminKit | null>(null);

export function AdminKitProvider({
	children,
	kit,
}: {
	children: ReactNode;
	kit: AdminKit;
}) {
	return (
		<AdminKitContext.Provider value={kit}>{children}</AdminKitContext.Provider>
	);
}

export function useAdminKit(): AdminKit {
	const kit = useContext(AdminKitContext);
	if (!kit) {
		throw new Error("Admin views must be rendered inside AdminKitProvider");
	}
	return kit;
}
