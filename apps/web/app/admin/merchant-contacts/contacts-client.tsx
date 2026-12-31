"use client";

import type { ColumnDef } from "@tanstack/react-table";
import {
	AdminPageHeader as PageHeader,
	AdminPageMeta as PageMeta,
} from "@updatenight/ui/components/admin/admin-page";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { EmptyState } from "@updatenight/ui/components/empty";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { LocalTime, useFormatTime } from "@updatenight/ui/components/time-zone";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
	type AdminMerchantContactRow,
	type ContactFilter,
	filterContacts,
} from "@/src/lib/deals-admin";
import { guardActions } from "@/src/lib/two-step/confirm";
import { optOutMerchantContactAction } from "./actions";

// The API may ask for a second step before it does these.
const guarded = guardActions({ optOutMerchantContactAction });

const FILTER_OPTIONS: readonly { label: string; value: ContactFilter }[] = [
	{ value: "all", label: "All contacts" },
	{
		value: "reachable",
		label: "Reachable (not opted out, bounced or complained)",
	},
	{ value: "opted-out", label: "Opted out" },
	{ value: "bounced", label: "Bounced" },
];

const LINK_CLASS = "underline-offset-4 hover:underline focus-visible:underline";

function Flags({ contact }: { contact: AdminMerchantContactRow }) {
	const formatTime = useFormatTime();
	const flags: { cls: string; label: string; title: string }[] = [];
	if (contact.optedOut) {
		flags.push({
			cls: "bg-foreground/10 text-foreground/70",
			label: "Opted out",
			title: `Opted out ${formatTime(contact.optedOutAt, "date")}`.trim(),
		});
	}
	if (contact.bounced) {
		flags.push({
			cls: "bg-destructive/10 text-destructive",
			label: "Bounced",
			title: `Bounced ${formatTime(contact.bouncedAt, "date")}`.trim(),
		});
	}
	if (contact.complained) {
		flags.push({
			cls: "bg-amber-500/10 text-amber-800 dark:text-amber-400",
			label: "Complained",
			title: "Marked a mail as spam",
		});
	}
	if (flags.length === 0) {
		return <span className="text-muted-foreground text-xs">Reachable</span>;
	}
	return (
		<div className="flex flex-wrap gap-1">
			{flags.map((flag) => (
				<Badge
					className={`border-transparent ${flag.cls}`}
					key={flag.label}
					title={flag.title}
					variant="outline"
				>
					{flag.label}
				</Badge>
			))}
		</div>
	);
}

export function MerchantContactsClient({
	available,
	initialContacts,
}: {
	available: boolean;
	initialContacts: AdminMerchantContactRow[];
}) {
	const [contacts, setContacts] = useState(initialContacts);
	const [filter, setFilter] = useState<ContactFilter>("all");
	const [busyId, setBusyId] = useState<string | null>(null);
	const { confirm, dialog: confirmDialog } = useConfirm();

	const shown = useMemo(
		() => filterContacts(contacts, filter),
		[contacts, filter]
	);

	async function optOut(contact: AdminMerchantContactRow) {
		const confirmed = await confirm({
			title: "Opt out this contact?",
			description: `${contact.email} gets no more invites or reminders. This cannot be undone from admin.`,
			actionLabel: "Opt out",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		setBusyId(contact._id);
		try {
			const result = await guarded.optOutMerchantContactAction(contact._id);
			if (!result.ok) {
				toast.error(result.error ?? "Could not opt out the contact.");
				return;
			}
			const updated = result.contact ?? {
				...contact,
				optedOut: true,
				optedOutAt: new Date().toISOString(),
			};
			setContacts((current) =>
				current.map((row) => (row._id === contact._id ? updated : row))
			);
			toast.success(`${contact.email} opted out`);
		} finally {
			setBusyId(null);
		}
	}

	const columns: ColumnDef<AdminMerchantContactRow>[] = [
		{
			id: "merchant",
			accessorFn: (row) => row.merchantName ?? row.merchantUrl,
			header: () => <span className="text-sm">Merchant</span>,
			size: 220,
			meta: { label: "Merchant" },
			cell: ({ row }) => (
				<div className="flex min-w-0 flex-col">
					<span className="truncate font-medium text-sm">
						{row.original.merchantName ?? "Unnamed"}
					</span>
					<a
						className={`truncate text-muted-foreground text-xs ${LINK_CLASS}`}
						href={row.original.merchantUrl}
						rel="noopener noreferrer nofollow"
						target="_blank"
					>
						{row.original.merchantUrl}
					</a>
				</div>
			),
		},
		{
			accessorKey: "email",
			header: "Email",
			size: 220,
			meta: { cell: { variant: "short-text" } },
		},
		{
			id: "emailSource",
			accessorKey: "emailSource",
			header: () => <span className="text-sm">Found on</span>,
			size: 120,
			enableSorting: false,
			meta: { label: "Found on" },
			cell: ({ row }) => (
				<a
					className={`text-xs ${LINK_CLASS}`}
					href={row.original.emailSource}
					rel="noopener noreferrer nofollow"
					target="_blank"
					title={row.original.emailSource}
				>
					Source page
				</a>
			),
		},
		{
			id: "flags",
			accessorFn: (row) =>
				[
					row.optedOut ? "opted out" : "",
					row.bounced ? "bounced" : "",
					row.complained ? "complained" : "",
				]
					.filter(Boolean)
					.join(", "),
			header: () => <span className="text-sm">Flags</span>,
			size: 190,
			meta: { label: "Flags" },
			cell: ({ row }) => <Flags contact={row.original} />,
		},
		{
			id: "lastInvitedAt",
			accessorFn: (row) => row.lastInvitedAt ?? "",
			header: () => <span className="text-sm">Last invited</span>,
			size: 120,
			meta: { label: "Last invited" },
			cell: ({ row }) => (
				<span className="text-sm">
					<LocalTime
						fallback="None"
						format="date"
						value={row.original.lastInvitedAt}
					/>
				</span>
			),
		},
		{
			id: "invitedCampaigns",
			accessorFn: (row) => String(row.invitedCampaignIds?.length ?? 0),
			header: "Campaigns invited",
			size: 130,
			meta: { cell: { variant: "short-text" } },
		},
		{
			id: "actions",
			header: () => <span className="sr-only">Actions</span>,
			size: 110,
			enableSorting: false,
			enableHiding: false,
			cell: ({ row }) =>
				row.original.optedOut ? null : (
					<Button
						aria-label={`Opt out ${row.original.merchantName}`}
						disabled={busyId === row.original._id}
						onClick={() => optOut(row.original)}
						size="sm"
						variant="secondary"
					>
						Opt out
					</Button>
				),
		},
	];

	const grid = useDataGrid<AdminMerchantContactRow>({
		data: shown,
		columns,
		readOnly: true,
		rowHeight: "medium",
		enableSearch: true,
		getRowId: (row) => row._id,
	});

	const optedOut = contacts.filter((contact) => contact.optedOut).length;
	const bounced = contacts.filter((contact) => contact.bounced).length;

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-6">
			{confirmDialog}
			<PageHeader
				actions={
					<PageMeta>
						{contacts.length} total · {optedOut} opted out · {bounced} bounced
					</PageMeta>
				}
				subtitle="Read only. Invites skip opted-out, bounced and complained contacts. Admin can only opt a contact out."
				title="Merchant contacts"
			/>

			{available ? null : (
				<p className="rounded-2xl bg-amber-500/15 px-6 py-4 text-[15px] text-amber-950 dark:text-amber-100">
					The merchant contacts admin route did not answer. It may not be live
					yet, so this list can be incomplete.
				</p>
			)}

			<div className="flex flex-wrap items-end gap-3">
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="contacts-filter"
					>
						Show
					</label>
					<NativeSelect
						id="contacts-filter"
						onChange={(event) => setFilter(event.target.value as ContactFilter)}
						size="sm"
						value={filter}
					>
						{FILTER_OPTIONS.map((option) => (
							<NativeSelectOption key={option.value} value={option.value}>
								{option.label}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
				{shown.length > 0 ? (
					<>
						<DataGridSortMenu table={grid.table} />
						<DataGridViewMenu table={grid.table} />
					</>
				) : null}
			</div>

			{shown.length === 0 ? (
				<EmptyState
					description="Contacts appear here once the contact discovery has found merchant addresses."
					title="No contacts"
				/>
			) : (
				<DataGrid {...grid} fill label="Merchant contacts" />
			)}
		</div>
	);
}
