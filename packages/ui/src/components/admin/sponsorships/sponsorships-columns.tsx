import type { ColumnDef } from "@tanstack/react-table";
import { LocalTime } from "@updatenight/ui/components/time-zone";

export interface SponsorshipRow {
	_id: string;
	companyName?: string;
	endsAt?: string;
	polarOrderId?: string;
	polarSubscriptionId?: string;
	slot: string;
	startsAt?: string;
	status: string;
	websiteUrl?: string;
}

export const SPONSORSHIP_SLOTS = [
	{ value: "starter", label: "Starter", badge: "bg-blue-500/15 text-blue-400" },
	{
		value: "newsletter",
		label: "Newsletter",
		badge: "bg-purple-500/15 text-purple-400",
	},
	{
		value: "platinum",
		label: "Platinum",
		badge: "bg-foreground/10 text-foreground/70",
	},
	{
		value: "spotlight",
		label: "Spotlight",
		badge: "bg-emerald-500/15 text-emerald-400",
	},
] as const;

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
		size: 100,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "active", label: "Active" },
					{ value: "pending", label: "Pending" },
					{ value: "canceled", label: "Canceled" },
					{ value: "expired", label: "Expired" },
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
