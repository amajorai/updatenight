import type { ColumnDef } from "@tanstack/react-table";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { CheckIcon } from "lucide-react";
import type { BrandRow } from "./brands-shared";

// ---------------------------------------------------------------------------
// Column definitions
// ---------------------------------------------------------------------------

export const BRAND_COLUMNS: ColumnDef<BrandRow>[] = [
	getDataGridSelectColumn<BrandRow>(),
	{
		id: "logo",
		header: "Logo",
		size: 52,
		enableSorting: false,
		cell: ({ row }) => {
			const brand = row.original;
			return brand.logo ? (
				// biome-ignore lint/performance/noImgElement: admin page with dynamic brand logo URLs
				<img
					alt={brand.name}
					className="ml-2 size-6 rounded object-cover ring-1 ring-foreground/10"
					height={24}
					src={brand.logo}
					width={24}
				/>
			) : (
				<div className="ml-2 flex size-6 items-center justify-center rounded bg-foreground/10 font-medium text-foreground/40 text-xs">
					{brand.name[0]}
				</div>
			);
		},
	},
	{
		accessorKey: "name",
		header: "Name",
		size: 200,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "slug",
		header: "Slug",
		size: 160,
		cell: ({ getValue }) => (
			<span className="px-2 font-mono text-muted-foreground text-xs">
				{getValue() as string}
			</span>
		),
	},
	{
		accessorKey: "website",
		header: "Website",
		size: 200,
		meta: { cell: { variant: "url" } },
	},
	{
		accessorKey: "verified",
		header: "Verified",
		size: 80,
		cell: ({ getValue }) => {
			const verified = getValue() === true;
			return (
				<span
					aria-label={verified ? "Verified" : "Not verified"}
					className="px-2"
					role="img"
				>
					{verified ? (
						<CheckIcon aria-hidden="true" className="size-4 text-primary" />
					) : null}
				</span>
			);
		},
	},
	{
		accessorKey: "entryCount",
		header: "Entries",
		size: 80,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-sm">
				{getValue() as number}
			</span>
		),
	},
	{
		accessorKey: "description",
		header: "Description",
		size: 280,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "createdAt",
		header: "Created",
		size: 110,
		cell: ({ getValue }) => {
			const value = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{value ? new Date(value).toLocaleDateString() : "–"}
				</span>
			);
		},
	},
];
