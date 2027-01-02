import type { ColumnDef } from "@tanstack/react-table";
import type {
	ToolRequestAiReview,
	ToolRequestDraft,
	ToolRequestKind,
	ToolRequestMatch,
} from "@updatenight/types/tool-request";
import { StatusBadge } from "@updatenight/ui/components/badge";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import {
	KIND_LABELS,
	VERDICT_BADGE,
	verdictLabel,
} from "@updatenight/ui/lib/admin/tool-requests";

export interface ToolRequestRow {
	_id: string;
	aiReview?: ToolRequestAiReview | null;
	createdAt: string;
	decidedAt?: string | null;
	draft?: ToolRequestDraft | null;
	/** The entry an approval created. */
	entry?: ToolRequestMatch | null;
	kind?: ToolRequestKind;
	/** A listed entry with the same address or name. */
	match?: ToolRequestMatch | null;
	name?: string;
	note?: string;
	ogDescription?: string;
	ogImage?: string;
	ogTitle?: string;
	orgId?: string;
	priority?: boolean;
	publisherName?: string;
	rejectionReason?: string | null;
	requester?: { email: string; name: string } | null;
	status: string;
	url: string;
	userId?: string;
}

/** The name an admin knows a request by. */
export function requestTitle(row: ToolRequestRow): string {
	return row.draft?.name || row.name || row.ogTitle || row.url;
}

/** Columns of the tool requests grid, after the select column. */
export const TOOL_REQUEST_COLUMNS: ColumnDef<ToolRequestRow>[] = [
	{
		accessorKey: "status",
		header: "Status",
		size: 110,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "pending", label: "Waiting", state: "waiting" },
					{ value: "approved", label: "Approved", state: "good" },
					{ value: "rejected", label: "Rejected", state: "bad" },
					{ value: "reviewed", label: "Reviewed", state: "good" },
				],
			},
		},
	},
	{
		id: "ai",
		accessorFn: (row) => verdictLabel(row.aiReview),
		header: "AI check",
		size: 130,
		cell: ({ row }) => {
			const review = row.original.aiReview;
			const verdict = review?.state === "done" ? review.verdict : undefined;
			return (
				<span className="block truncate px-2">
					<StatusBadge state={verdict ? VERDICT_BADGE[verdict] : "off"}>
						{verdictLabel(review)}
					</StatusBadge>
				</span>
			);
		},
	},
	{
		id: "title",
		accessorFn: requestTitle,
		header: "Name",
		size: 200,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-sm">
				{getValue() as string}
			</span>
		),
	},
	{
		id: "kind",
		accessorFn: (row) => KIND_LABELS[row.draft?.kind ?? row.kind ?? "tool"],
		header: "Type",
		size: 110,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{getValue() as string}
			</span>
		),
	},
	{
		accessorKey: "url",
		header: "URL",
		size: 240,
		meta: { cell: { variant: "url" } },
	},
	{
		id: "reason",
		accessorFn: (row) => row.aiReview?.reason ?? "",
		header: "AI reason",
		size: 280,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "None"}
			</span>
		),
	},
	{
		id: "requester",
		accessorFn: (row) =>
			row.requester?.name || row.requester?.email || row.userId || "",
		header: "Asked by",
		size: 150,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "None"}
			</span>
		),
	},
	{
		accessorKey: "publisherName",
		header: "Publisher",
		size: 140,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string | undefined) ?? "None"}
			</span>
		),
	},
	{
		accessorKey: "note",
		header: "Note",
		size: 200,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string | undefined) ?? "None"}
			</span>
		),
	},
	{
		accessorKey: "createdAt",
		header: "Submitted",
		size: 130,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				<LocalTime format="dateTime" value={getValue() as string} />
			</span>
		),
	},
];
