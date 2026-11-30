"use client";

import {
	REFERRAL_STATUSES,
	type ReferralStatus,
} from "@updatenight/types/referral";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@updatenight/ui/components/table";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/src/components/page-header";
import { formatReferralDay } from "@/src/lib/referral/program";
import {
	type AdminReferralList,
	type AdminReferralRow,
	approveReferralAction,
	fetchAdminReferralsAction,
	rejectReferralAction,
} from "./actions";

const STATUS_COLORS: Record<ReferralStatus, string> = {
	pending: "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400",
	qualified: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
	rewarded: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
	rejected: "bg-foreground/10 text-foreground/60",
};

const REASONS: Record<string, string> = {
	self_referral_email: "Same mailbox as the referrer",
	self_referral_device: "Same address and browser as the referrer",
	refunded: "Payment refunded",
	yearly_cap: "Yearly cap reached",
	admin: "Rejected by an admin",
};

type Filter = ReferralStatus | "all";
const FILTERS: Filter[] = ["all", ...REFERRAL_STATUSES];

function dueNow(row: AdminReferralRow, now: number): boolean {
	return (
		row.status === "qualified" &&
		row.rewardDueAt !== undefined &&
		new Date(row.rewardDueAt).getTime() <= now
	);
}

function Party({ email, id }: { email: string | null; id: string }) {
	return (
		<div className="min-w-0">
			<p className="truncate text-sm">{email ?? "Deleted account"}</p>
			<p className="truncate text-muted-foreground text-xs">{id.slice(-10)}</p>
		</div>
	);
}

function Dates({ row }: { row: AdminReferralRow }) {
	const joined = formatReferralDay(row.createdAt);
	const paid = formatReferralDay(row.qualifiedAt);
	const due = formatReferralDay(row.rewardDueAt);
	const rewarded = formatReferralDay(row.rewardedAt);
	return (
		<div className="text-muted-foreground text-xs leading-relaxed">
			{joined && <p>Joined {joined}</p>}
			{paid && <p>Paid {paid}</p>}
			{row.status === "qualified" && due && <p>Reward due {due}</p>}
			{rewarded && <p>Rewarded {rewarded}</p>}
		</div>
	);
}

export function AdminReferralsList({
	initial,
}: {
	initial: AdminReferralList;
}) {
	const [list, setList] = useState(initial);
	const [filter, setFilter] = useState<Filter>("all");
	const [busy, setBusy] = useState<string | null>(null);
	const { confirm, dialog: confirmDialog } = useConfirm();

	const load = async (next: Filter) => {
		const fresh = await fetchAdminReferralsAction(
			next === "all" ? undefined : next
		);
		if (fresh.loaded) {
			setList(fresh);
		} else {
			toast.error("The referrals could not be loaded.");
		}
	};

	const pickFilter = async (next: Filter) => {
		setFilter(next);
		await load(next);
	};

	const run = async (
		row: AdminReferralRow,
		action: () => Promise<{ error?: string; ok: boolean }>,
		done: string
	) => {
		setBusy(row.id);
		try {
			const result = await action();
			if (result.ok) {
				toast.success(done);
			} else {
				toast.error(result.error ?? "That did not work.");
			}
			await load(filter);
		} catch {
			toast.error("That did not work.");
		} finally {
			setBusy(null);
		}
	};

	const approve = async (row: AdminReferralRow, byHand: boolean) => {
		const confirmed = await confirm({
			title: byHand ? "Mark as granted by hand?" : "Grant the free month?",
			description: byHand
				? `Use this only after you added the month for ${row.referrer.email ?? "the referrer"} in Polar. Nothing is changed in billing here.`
				: `${row.referrer.email ?? "The referrer"} gets one free month of Pro for this referral.`,
			actionLabel: byHand ? "Mark as granted" : "Grant month",
		});
		if (!confirmed) {
			return;
		}
		await run(
			row,
			() => approveReferralAction(row.id, byHand),
			byHand ? "Marked as granted." : "Free month granted."
		);
	};

	const reject = async (row: AdminReferralRow) => {
		const confirmed = await confirm({
			title: "Reject this referral?",
			description:
				"It will never earn a reward. This cannot be undone from this page.",
			actionLabel: "Reject referral",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		await run(row, () => rejectReferralAction(row.id), "Referral rejected.");
	};

	const now = Date.now();

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<PageHeader title="Referrals" />
				<span className="text-foreground/40 text-sm">
					{list.due} due · {list.items.length} listed
				</span>
			</div>

			{list.loaded ? null : (
				<p className="rounded-xl border border-border px-4 py-3 text-muted-foreground text-sm">
					The referrals could not be loaded. Reload the page in a moment.
				</p>
			)}

			{list.loaded && !list.rewardsEnabled && (
				<p className="rounded-xl border border-border bg-foreground/[0.03] px-4 py-3 text-sm">
					Rewards are switched off. Nothing is granted, here or by the daily
					job, until REFERRAL_REWARDS_ENABLED is set to true on the server.
					Rejecting works.
				</p>
			)}

			<div className="flex flex-wrap gap-1">
				{FILTERS.map((item) => (
					<Button
						aria-pressed={filter === item}
						className="capitalize"
						key={item}
						onClick={() => pickFilter(item)}
						size="sm"
						variant={filter === item ? "secondary" : "ghost"}
					>
						{item}
					</Button>
				))}
			</div>

			{list.loaded && list.items.length === 0 ? (
				<p className="rounded-xl border border-border border-dashed px-4 py-8 text-center text-muted-foreground text-sm">
					No referrals with this status.
				</p>
			) : null}

			{list.items.length > 0 && (
				<div className="overflow-x-auto rounded-xl border border-border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Status</TableHead>
								<TableHead>Referrer</TableHead>
								<TableHead>New user</TableHead>
								<TableHead>Link</TableHead>
								<TableHead>Dates</TableHead>
								<TableHead>Checks</TableHead>
								<TableHead className="text-right">Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{list.items.map((row) => {
								const canReject =
									row.status === "pending" || row.status === "qualified";
								const isBusy = busy === row.id;
								return (
									<TableRow key={row.id}>
										<TableCell>
											<Badge
												className={`border-transparent ${STATUS_COLORS[row.status] ?? ""}`}
												variant="outline"
											>
												{row.status}
											</Badge>
										</TableCell>
										<TableCell className="max-w-56">
											<Party email={row.referrer.email} id={row.referrer.id} />
										</TableCell>
										<TableCell className="max-w-56">
											<Party email={row.referred.email} id={row.referred.id} />
										</TableCell>
										<TableCell>
											<p className="text-sm">{row.code}</p>
											<p className="text-muted-foreground text-xs">
												{row.source}
											</p>
										</TableCell>
										<TableCell>
											<Dates row={row} />
										</TableCell>
										<TableCell className="max-w-56 text-xs">
											{row.rejectedReason && (
												<p>
													{REASONS[row.rejectedReason] ?? row.rejectedReason}
												</p>
											)}
											{row.sameAddress > 0 && (
												<p className="text-amber-600 dark:text-amber-400">
													{row.sameAddress} more from the same address
												</p>
											)}
											{dueNow(row, now) && <p>Wait is over</p>}
											{row.orderId && (
												<p className="truncate text-muted-foreground">
													Order {row.orderId}
												</p>
											)}
										</TableCell>
										<TableCell>
											<div className="flex flex-wrap justify-end gap-1">
												{row.status === "qualified" && (
													<>
														<Button
															disabled={isBusy || !list.rewardsEnabled}
															onClick={() => approve(row, false)}
															size="xs"
														>
															Approve
														</Button>
														<Button
															disabled={isBusy || !list.rewardsEnabled}
															onClick={() => approve(row, true)}
															size="xs"
															variant="outline"
														>
															Granted by hand
														</Button>
													</>
												)}
												{canReject && (
													<Button
														disabled={isBusy}
														onClick={() => reject(row)}
														size="xs"
														variant="destructive"
													>
														Reject
													</Button>
												)}
											</div>
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				</div>
			)}
			{confirmDialog}
		</div>
	);
}
