import type { ColumnDef } from "@tanstack/react-table";
import { needsEntry } from "@updatenight/config/sponsor-plans";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";

export interface SponsorshipRow {
	_id: string;
	companyName?: string;
	endsAt?: string;
	/** The entry the place shows. */
	entryId?: string | null;
	entryName?: string;
	/** The kind of entry a category place is for. */
	kind?: string;
	polarOrderId?: string;
	polarSubscriptionId?: string;
	slot: string;
	startsAt?: string;
	status: string;
	websiteUrl?: string;
}

export const SPONSORSHIP_SLOTS = [
	{
		value: "starter",
		label: "Starter",
	},
	{
		value: "newsletter",
		label: "Newsletter",
	},
	{
		value: "platinum",
		label: "Platinum",
	},
	{
		value: "spotlight",
		label: "Spotlight",
	},
] as const;

const NO_TOOL_YET = "No tool yet";
const ENDED = new Set(["canceled", "expired"]);

/** Whether the place shows a tool that can be picked, now or once it runs. */
export function takesTool(
	row: Pick<SponsorshipRow, "slot" | "status">
): boolean {
	return needsEntry(row.slot) && !ENDED.has(row.status);
}

/** The tool a place shows, or that a running place still shows nothing. */
export function toolLabel(
	row: Pick<SponsorshipRow, "entryId" | "entryName" | "slot" | "status">
): string {
	if (row.entryId) {
		return row.entryName || "Linked";
	}
	return row.status === "active" && needsEntry(row.slot) ? NO_TOOL_YET : "None";
}

function DateCell({ value }: { value: unknown }) {
	return (
		<span className="px-2 text-muted-foreground text-xs">
			<LocalTime
				fallback="None"
				format="date"
				value={value as string | null | undefined}
			/>
		</span>
	);
}

/** Columns of the sponsorships grid, after the select column. */
export const SPONSORSHIP_COLUMNS: ColumnDef<SponsorshipRow>[] = [
	{
		accessorKey: "slot",
		header: "Slot",
		size: 110,
		meta: {
			cell: {
				variant: "select",
				options: SPONSORSHIP_SLOTS.map(({ label, value }) => ({
					label,
					value,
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
				options: [
					{ value: "active", label: "Active", state: "good" },
					{ value: "pending", label: "Pending", state: "waiting" },
					{ value: "canceled", label: "Canceled", state: "bad" },
					{ value: "expired", label: "Expired", state: "off" },
				],
			},
		},
	},
	{
		accessorKey: "companyName",
		header: "Company",
		size: 160,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "websiteUrl",
		header: "Website",
		size: 200,
		meta: { cell: { variant: "url" } },
	},
	{
		id: "tool",
		accessorFn: toolLabel,
		header: "Tool",
		size: 150,
		cell: ({ getValue }) => {
			const label = getValue() as string;
			return (
				<span
					className={cn(
						"block truncate px-2 text-xs",
						label === NO_TOOL_YET
							? "font-medium text-destructive"
							: "text-muted-foreground"
					)}
				>
					{label}
				</span>
			);
		},
	},
	{
		accessorKey: "startsAt",
		header: "Starts",
		size: 110,
		cell: ({ getValue }) => <DateCell value={getValue()} />,
	},
	{
		accessorKey: "endsAt",
		header: "Ends",
		size: 110,
		cell: ({ getValue }) => <DateCell value={getValue()} />,
	},
	{
		accessorKey: "polarSubscriptionId",
		header: "Subscription ID",
		size: 160,
		cell: ({ getValue, row }) => {
			const id =
				(getValue() as string | undefined) ?? row.original.polarOrderId;
			return (
				<span className="px-2 text-muted-foreground text-xs tabular-nums">
					{id ? `${id.slice(0, 14)}…` : "None"}
				</span>
			);
		},
	},
];
