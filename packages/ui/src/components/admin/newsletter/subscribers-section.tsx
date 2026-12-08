"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type {
	AdminSubscriber,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import { SUBSCRIBER_STATUSES } from "@updatenight/types/newsletter";
import {
	AdminNotice,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@updatenight/ui/components/table";
import { cn } from "@updatenight/ui/lib/utils";
import { Search } from "lucide-react";
import { useState } from "react";
import { TABLE_PANEL_CLASS, TABLE_ROW_CLASS } from "./issues-section";
import {
	NEWSLETTER_KEYS,
	type NewsletterApi,
	type SubscriberQuery,
} from "./newsletter-api";
import {
	formatCount,
	pageCount,
	plural,
	readerDay,
	SOURCE_LABEL,
	SUBSCRIBER_STATUS_LABEL,
} from "./newsletter-format";
import {
	ErrorBlock,
	LoadingBlock,
	SubscriberStatusLabel,
	useNewsletterWrite,
} from "./newsletter-parts";

const REMOVABLE: readonly SubscriberStatus[] = ["pending", "active"];
/** Short pages keep the import below in reach, on a phone too. */
const PAGE_SIZE = 25;

function cadences(reader: AdminSubscriber): string {
	const parts: string[] = [];
	if (reader.weekly) {
		parts.push("Weekly");
	}
	if (reader.daily) {
		parts.push("Daily");
	}
	return parts.length > 0 ? parts.join(", ") : "None";
}

/** The search box and status filter; a search runs on Enter or the button. */
function SubscriberFilters({
	onChange,
	query,
}: {
	onChange: (query: SubscriberQuery) => void;
	query: SubscriberQuery;
}) {
	const [text, setText] = useState(query.q ?? "");
	const search = () =>
		onChange({ ...query, page: 1, q: text.trim() || undefined });
	return (
		<div className="flex flex-wrap items-center gap-2">
			<div className="flex w-full gap-2 sm:w-auto">
				<Input
					aria-label="Search readers by address"
					className="w-full sm:w-72"
					onChange={(event) => setText(event.target.value)}
					onKeyDown={(event) => {
						if (
							event.key === "Enter" &&
							!(event.nativeEvent.isComposing || event.keyCode === 229)
						) {
							search();
						}
					}}
					placeholder="Search by address…"
					type="search"
					value={text}
				/>
				<Button
					aria-label="Search readers"
					onClick={search}
					size="icon"
					variant="secondary"
				>
					<Search className="size-4" />
				</Button>
			</div>
			<NativeSelect
				aria-label="Show readers by status"
				onChange={(event) => {
					const value = event.target.value as SubscriberStatus | "";
					onChange({ ...query, page: 1, status: value || undefined });
				}}
				value={query.status ?? ""}
			>
				<NativeSelectOption value="">Every status</NativeSelectOption>
				{SUBSCRIBER_STATUSES.map((status) => (
					<NativeSelectOption key={status} value={status}>
						{SUBSCRIBER_STATUS_LABEL[status]}
					</NativeSelectOption>
				))}
			</NativeSelect>
		</div>
	);
}

function SubscriberRow({
	busy,
	onRemove,
	reader,
	zone,
}: {
	busy: boolean;
	onRemove: (reader: AdminSubscriber) => void;
	reader: AdminSubscriber;
	zone: string | undefined;
}) {
	// A fixed height, so rows without a Remove button line up with the rest.
	return (
		<TableRow className={cn("h-12", TABLE_ROW_CLASS)}>
			<TableCell className="max-w-[18rem] truncate font-medium">
				{reader.email}
			</TableCell>
			<TableCell>
				<SubscriberStatusLabel status={reader.status} />
			</TableCell>
			<TableCell>{cadences(reader)}</TableCell>
			<TableCell>{SOURCE_LABEL[reader.source]}</TableCell>
			<TableCell className="tabular-nums">
				{readerDay(reader.createdAt, zone)}
			</TableCell>
			<TableCell className="text-right tabular-nums">
				{formatCount(reader.received)}
			</TableCell>
			<TableCell className="text-right">
				{REMOVABLE.includes(reader.status) && (
					<Button
						aria-label={`Remove ${reader.email}`}
						disabled={busy}
						onClick={() => onRemove(reader)}
						size="xs"
						variant="ghost"
					>
						Remove
					</Button>
				)}
			</TableCell>
		</TableRow>
	);
}

/** One reader on a phone, where the table does not fit. */
function SubscriberListItem({
	busy,
	onRemove,
	reader,
}: {
	busy: boolean;
	onRemove: (reader: AdminSubscriber) => void;
	reader: AdminSubscriber;
}) {
	return (
		<li className="flex items-start justify-between gap-3 px-3 py-3 text-[15px]">
			<span className="flex min-w-0 flex-col gap-1">
				<span className="truncate font-medium text-foreground">
					{reader.email}
				</span>
				<span className="flex flex-wrap items-center gap-x-3 text-[14px] text-foreground/60">
					<SubscriberStatusLabel status={reader.status} />
					<span>{cadences(reader)}</span>
					<span className="tabular-nums">
						{plural(reader.received, "email")}
					</span>
				</span>
			</span>
			{REMOVABLE.includes(reader.status) && (
				<Button
					aria-label={`Remove ${reader.email}`}
					disabled={busy}
					onClick={() => onRemove(reader)}
					size="xs"
					variant="ghost"
				>
					Remove
				</Button>
			)}
		</li>
	);
}

function Pager({
	onPage,
	page,
	pages,
}: {
	onPage: (page: number) => void;
	page: number;
	pages: number;
}) {
	return (
		<nav aria-label="Reader pages" className="flex items-center gap-3">
			<Button
				disabled={page <= 1}
				onClick={() => onPage(page - 1)}
				size="sm"
				variant="secondary"
			>
				Previous
			</Button>
			<span className="text-[14px] text-foreground/55 tabular-nums">
				Page {formatCount(page)} of {formatCount(pages)}
			</span>
			<Button
				disabled={page >= pages}
				onClick={() => onPage(page + 1)}
				size="sm"
				variant="secondary"
			>
				Next
			</Button>
		</nav>
	);
}

/** Every reader: search, filter, page through, remove one, download all. */
export function SubscribersSection({ api }: { api: NewsletterApi }) {
	const [query, setQuery] = useState<SubscriberQuery>({
		page: 1,
		pageSize: PAGE_SIZE,
	});
	const list = useQuery({
		queryKey: NEWSLETTER_KEYS.subscribers(query),
		queryFn: () => api.subscribers(query),
		placeholderData: keepPreviousData,
	});
	// The overview is cached by the blocks above; it holds the newsletter time
	// zone the join days are counted in.
	const zone = useQuery({
		queryKey: NEWSLETTER_KEYS.overview,
		queryFn: () => api.overview(),
	}).data?.automation.timezone;
	const { confirm, dialog } = useConfirm();
	const { busy, run } = useNewsletterWrite();

	async function remove(reader: AdminSubscriber) {
		const ok = await confirm({
			title: "Remove this reader?",
			description: `${reader.email} gets no more email from Update Night. Only the reader can subscribe again.`,
			actionLabel: "Remove reader",
			destructive: true,
		});
		if (ok) {
			await run(reader.id, () => api.removeSubscriber(reader.id), {
				failure: "The reader could not be removed",
				success: "Reader removed",
			});
		}
	}

	const data = list.data;
	return (
		<AdminSection
			action={
				<a
					className={buttonVariants({ size: "sm", variant: "secondary" })}
					download
					href={api.csvHref}
				>
					Download CSV
				</a>
			}
			description="Readers newest first. Removing one unsubscribes the address; nobody can be added or brought back by hand."
			title="Subscribers"
		>
			<SubscriberFilters
				key={query.q ?? ""}
				onChange={setQuery}
				query={query}
			/>
			{list.isPending && <LoadingBlock label="Loading readers" />}
			{list.isError && (
				<ErrorBlock
					message="The readers could not be loaded."
					onRetry={() => list.refetch()}
				/>
			)}
			{data && data.subscribers.length === 0 && (
				<AdminNotice>
					{query.q || query.status
						? "No reader matches this search."
						: "No readers yet. Import the Substack list below, or wait for the first sign-up."}
				</AdminNotice>
			)}
			{data && data.subscribers.length > 0 && (
				<div className="flex flex-col gap-3">
					<ul
						aria-busy={list.isFetching}
						className={cn(
							"flex flex-col divide-y divide-foreground/[0.06] md:hidden",
							TABLE_PANEL_CLASS
						)}
					>
						{data.subscribers.map((reader) => (
							<SubscriberListItem
								busy={busy !== null}
								key={reader.id}
								onRemove={remove}
								reader={reader}
							/>
						))}
					</ul>
					<div
						aria-busy={list.isFetching}
						className={cn("hidden md:block", TABLE_PANEL_CLASS)}
					>
						<Table>
							<TableHeader>
								<TableRow className={TABLE_ROW_CLASS}>
									<TableHead>Address</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Gets</TableHead>
									<TableHead>Came from</TableHead>
									<TableHead>Joined</TableHead>
									<TableHead className="text-right">Received</TableHead>
									<TableHead>
										<span className="sr-only">Actions</span>
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{data.subscribers.map((reader) => (
									<SubscriberRow
										busy={busy !== null}
										key={reader.id}
										onRemove={remove}
										reader={reader}
										zone={zone}
									/>
								))}
							</TableBody>
						</Table>
					</div>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<span className="text-[14px] text-foreground/55 tabular-nums">
							{plural(data.total, "reader")}
						</span>
						<Pager
							onPage={(page) => setQuery({ ...query, page })}
							page={data.page}
							pages={pageCount(data.total, data.pageSize)}
						/>
					</div>
				</div>
			)}
			{dialog}
		</AdminSection>
	);
}
