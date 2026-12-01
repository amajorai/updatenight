"use client";

import {
	type AdminKit,
	AdminKitProvider,
} from "@updatenight/ui/components/admin/admin-kit";
import { AdminPageHeader } from "@updatenight/ui/components/admin/admin-page";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import type { AdminGridKit } from "@updatenight/ui/lib/admin/admin-grid";
import { sonnerNotifier } from "@updatenight/ui/lib/sonner-notifier";
import Link from "next/link";
import type { ReactNode } from "react";

// The grid's own props are wider than the part the admin views name, so it is
// handed over through the narrower AdminGridKit type.
const grid = {
	DataGrid,
	DataGridFilterMenu,
	DataGridSortMenu,
	DataGridViewMenu,
	getDataGridSelectColumn,
	useDataGrid,
} as unknown as AdminGridKit;

const webAdminKit: AdminKit = {
	grid,
	Link,
	notify: sonnerNotifier,
	PageHeader: AdminPageHeader,
};

/** Gives the shared admin views (packages/ui components/admin) the web app's parts. */
export function WebAdminKitProvider({ children }: { children: ReactNode }) {
	return <AdminKitProvider kit={webAdminKit}>{children}</AdminKitProvider>;
}
