import type { ColumnDef } from "@tanstack/react-table";
import type { CatalogEntryKind } from "@updatenight/types";
import { Badge } from "@updatenight/ui/components/badge";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import {
	ENTRY_PRICINGS,
	ENTRY_STATUSES,
	type EntryRow,
	type EntryStatus,
	entryKindOptions,
} from "@updatenight/ui/lib/admin/entries";
import type { BadgeState } from "@updatenight/ui/lib/badge-classes";
import { CheckIcon, FlagIcon, Loader2Icon } from "lucide-react";

const STATUS_STATE: Record<EntryStatus, BadgeState> = {
	archived: "off",
	draft: "waiting",
	published: "good",
};

/** Columns of the entries grid, after the select column; `kinds` fills the Kind menu. */
export function entryColumns(
	kinds: readonly CatalogEntryKind[]
): ColumnDef<EntryRow>[] {
	return [
		{
			accessorKey: "name",
			header: "Name",
			size: 200,
			meta: { cell: { variant: "short-text" } },
		},
		{
			accessorKey: "kind",
			header: "Kind",
			size: 150,
			meta: {
				cell: {
					variant: "select",
					options: entryKindOptions(kinds).map((kind) => ({
						...kind,
						type: kind.value,
					})),
				},
			},
		},
		{
			accessorKey: "status",
			header: "Status",
			size: 110,
			meta: {
				cell: {
					variant: "select",
					options: ENTRY_STATUSES.map((status) => ({
						...status,
						state: STATUS_STATE[status.value],
					})),
				},
			},
		},
		{
			accessorKey: "pricing",
			header: "Pricing",
			size: 120,
			meta: {
				cell: {
					variant: "select",
					options: ENTRY_PRICINGS,
				},
			},
		},
		{
			accessorKey: "featured",
			header: "Featured",
			size: 90,
			meta: { cell: { variant: "checkbox" } },
		},
		{
			accessorKey: "aiProcessed",
			header: () => "AI",
			size: 70,
			cell: ({ getValue }) => {
				const v = getValue() as boolean | "processing";
				if (v === "processing") {
					return (
						<Loader2Icon className="size-3 animate-spin text-muted-foreground" />
					);
				}
				return (
					<span
						className={`inline-flex font-medium text-xs ${v ? "text-emerald-800 dark:text-emerald-400" : "text-muted-foreground"}`}
					>
						{v ? <CheckIcon className="size-3.5" /> : "–"}
					</span>
				);
			},
		},
		{
			accessorKey: "pendingRequests",
			header: "Requests",
			size: 90,
			cell: ({ getValue }) => {
				const count = getValue() as number | undefined;
				if (!count) {
					return <span className="px-2 text-muted-foreground text-xs">–</span>;
				}
				return (
					<Badge icon={FlagIcon} tone="amber">
						{count}
					</Badge>
				);
			},
		},
		{
			accessorKey: "tagline",
			header: "Tagline",
			size: 280,
			meta: { cell: { variant: "short-text" } },
		},
		{
			accessorKey: "slug",
			header: "Slug",
			size: 160,
			cell: ({ getValue }) => (
				<span className="px-2 text-muted-foreground text-xs tabular-nums">
					{getValue() as string}
				</span>
			),
		},
		{
			accessorKey: "aiModel",
			header: "Model",
			size: 160,
			cell: ({ getValue }) => {
				const model = getValue() as string | null | undefined;
				return (
					<span className="px-2 text-muted-foreground text-xs tabular-nums">
						{model || "–"}
					</span>
				);
			},
		},
		{
			accessorKey: "aiProcessedAt",
			header: "Processed",
			size: 110,
			cell: ({ getValue }) => {
				const value = getValue() as string | null | undefined;
				return (
					<span className="px-2 text-muted-foreground text-xs">
						<LocalTime fallback="–" format="date" value={value} />
					</span>
				);
			},
		},
		{
			id: "brand",
			header: "Brand",
			size: 150,
			accessorFn: (row) =>
				typeof row.brandId === "object" && row.brandId ? row.brandId.name : "",
			cell: ({ getValue }) => (
				<span className="px-2 text-muted-foreground text-xs">
					{(getValue() as string) || "–"}
				</span>
			),
		},
		{
			id: "source",
			header: "Source",
			size: 100,
			accessorFn: (row) => row.source?.kind ?? "",
			cell: ({ getValue }) => (
				<span className="px-2 text-muted-foreground text-xs">
					{(getValue() as string) || "–"}
				</span>
			),
		},
		{
			accessorKey: "viewCount",
			header: "Views",
			size: 80,
			cell: ({ getValue }) => (
				<span className="px-2 text-muted-foreground text-xs tabular-nums">
					{(getValue() as number) ?? 0}
				</span>
			),
		},
		{
			id: "categories",
			header: "Categories",
			size: 200,
			accessorFn: (row) => row.categories?.join(", ") ?? "",
			cell: ({ getValue }) => (
				<span className="block truncate px-2 text-muted-foreground text-xs">
					{(getValue() as string) || "–"}
				</span>
			),
		},
		{
			id: "tagCount",
			header: "Tags",
			size: 80,
			accessorFn: (row) => row.tags?.length ?? 0,
			cell: ({ getValue }) => (
				<span className="px-2 text-muted-foreground text-xs tabular-nums">
					{(getValue() as number) || "–"}
				</span>
			),
		},
		{
			accessorKey: "publishedAt",
			header: "Published",
			size: 110,
			cell: ({ getValue }) => {
				const value = getValue() as string | undefined;
				return (
					<span className="px-2 text-muted-foreground text-xs">
						<LocalTime fallback="–" format="date" value={value} />
					</span>
				);
			},
		},
		{
			accessorKey: "updatedAt",
			header: "Updated",
			size: 110,
			cell: ({ getValue }) => {
				const value = getValue() as string | undefined;
				return (
					<span className="px-2 text-muted-foreground text-xs">
						<LocalTime fallback="–" format="date" value={value} />
					</span>
				);
			},
		},
		{
			accessorKey: "sponsored",
			header: "Sponsored",
			size: 90,
			cell: ({ getValue }) => {
				const value = getValue() as boolean | undefined;
				return (
					<span
						className={`inline-flex px-2 text-xs ${value ? "text-emerald-800 dark:text-emerald-400" : "text-muted-foreground"}`}
					>
						{value ? <CheckIcon className="size-3.5" /> : "–"}
					</span>
				);
			},
		},
	];
}
