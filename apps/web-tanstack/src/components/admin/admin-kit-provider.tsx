import { AdminPageHeader } from "@updatenight/ui/components/admin/admin-page";
import { Link } from "@tanstack/react-router";
import {
	type AdminKit,
	AdminKitProvider,
	type AdminLinkProps,
} from "@updatenight/ui/components/admin/admin-kit";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import type {
	AdminDataGridProps,
	AdminGridKit,
} from "@updatenight/ui/lib/admin/admin-grid";
import { sileoNotifier } from "@updatenight/ui/lib/sileo-notifier";
import type { ReactNode } from "react";

function AdminLink({ children, className, href }: AdminLinkProps) {
	return (
		<Link className={className} to={href}>
			{children}
		</Link>
	);
}

// This app's grid has no `fill` mode and keeps its fixed default height.
function FixedHeightDataGrid<TData>({
	fill: _fill,
	...props
}: AdminDataGridProps<TData>) {
	const Grid = DataGrid as unknown as AdminGridKit["DataGrid"];
	return <Grid {...props} />;
}

// The grid's own props are wider than the part the admin views name, so it is
// handed over through the narrower AdminGridKit type.
const grid = {
	DataGrid: FixedHeightDataGrid,
	DataGridFilterMenu,
	DataGridSortMenu,
	DataGridViewMenu,
	getDataGridSelectColumn,
	useDataGrid,
} as unknown as AdminGridKit;

const tanstackAdminKit: AdminKit = {
	grid,
	Link: AdminLink,
	notify: sileoNotifier,
	PageHeader: AdminPageHeader,
};

/** Gives the shared admin views (packages/ui components/admin) this app's parts. */
export function TanstackAdminKitProvider({
	children,
}: {
	children: ReactNode;
}) {
	return <AdminKitProvider kit={tanstackAdminKit}>{children}</AdminKitProvider>;
}
