"use client";

import {
	type SharedStackItemInput,
	type SharedStackSummary,
	sharedStackPath,
} from "@updatenight/types/stack";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Check, Link2, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import {
	PANEL_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { useCopy } from "@/src/components/share/copy-link";
import { apiDelete, apiPatch } from "@/src/lib/api";
import { isNotFoundError } from "@/src/lib/api-error";
import {
	leftOutMessage,
	stackErrorMessage,
	stackItemCount,
	stacksWithout,
	stacksWithUpdated,
} from "@/src/lib/shared-stacks";
import { useStackLink } from "./stack-link";

/**
 * The stacks the signed-in person has shared, under their stack: each with
 * its link, and the ways to bring it up to date or take it down. Nothing is
 * drawn without a shared stack, unless the list could not be loaded.
 */
export function SharedStacksSection({
	className,
	failed,
	onChange,
	onRetry,
	selected,
	stacks,
}: {
	className?: string;
	/** True when the list could not be loaded. */
	failed: boolean;
	/** Changes the list as it is then: another change can have come first. */
	onChange: (
		change: (current: SharedStackSummary[]) => SharedStackSummary[]
	) => void;
	onRetry: () => void;
	/** The selected stack items, which "Update from your stack" shares. */
	selected: SharedStackItemInput[];
	stacks: SharedStackSummary[];
}) {
	const { confirm, dialog } = useConfirm();
	const [busy, setBusy] = useState<string | null>(null);

	if (stacks.length === 0) {
		return failed ? (
			<section aria-labelledby="shared-stacks-title" className={className}>
				<h2 className={SECTION_TITLE} id="shared-stacks-title">
					Shared from your stack
				</h2>
				<LoadFailed
					message="We could not load your shared stacks."
					onRetry={onRetry}
				/>
			</section>
		) : null;
	}

	const dropFromList = (id: string) =>
		onChange((current) => stacksWithout(current, id));

	async function update(stack: SharedStackSummary) {
		const confirmed = await confirm({
			actionLabel: "Update stack",
			description: `Its ${stackItemCount(stack.itemCount)} will be replaced by the ${stackItemCount(selected.length)} selected in your stack. The link stays the same.`,
			title: `Update ${stack.title}?`,
		});
		if (!confirmed) {
			return;
		}
		setBusy(stack.id);
		try {
			const updated = await apiPatch<SharedStackSummary>(
				`/api/stacks/${stack.id}`,
				{ items: selected }
			);
			onChange((current) => stacksWithUpdated(current, updated));
			toast.success(
				`Shared stack updated. ${leftOutMessage(selected.length, updated.itemCount)}`.trim()
			);
		} catch (error) {
			if (isNotFoundError(error)) {
				dropFromList(stack.id);
			}
			toast.error(stackErrorMessage(error, "Could not update the stack."));
		} finally {
			setBusy(null);
		}
	}

	async function remove(stack: SharedStackSummary) {
		const confirmed = await confirm({
			actionLabel: "Delete stack",
			description:
				"Its link stops working for everyone. Your own stack is not changed.",
			destructive: true,
			title: `Delete ${stack.title}?`,
		});
		if (!confirmed) {
			return;
		}
		setBusy(stack.id);
		try {
			await apiDelete(`/api/stacks/${stack.id}`);
			dropFromList(stack.id);
			toast.success("Shared stack deleted.");
		} catch (error) {
			if (isNotFoundError(error)) {
				dropFromList(stack.id);
				return;
			}
			toast.error(stackErrorMessage(error, "Could not delete the stack."));
		} finally {
			setBusy(null);
		}
	}

	return (
		<section aria-labelledby="shared-stacks-title" className={className}>
			<h2 className={SECTION_TITLE} id="shared-stacks-title">
				Shared from your stack
			</h2>
			<p className="mt-1 text-[13px] text-foreground/60">
				{selected.length === 0
					? "Pages you made from your stack. Select items above to update one with them."
					: "Pages you made from your stack."}
			</p>
			{failed && (
				<LoadFailed
					message="We could not load your other shared stacks."
					onRetry={onRetry}
				/>
			)}
			<ul className="mt-4 flex flex-col gap-3">
				{stacks.map((stack) => (
					<li key={stack.id}>
						<SharedStackRow
							busy={busy === stack.id}
							canUpdate={selected.length > 0}
							onDelete={() => remove(stack)}
							onUpdate={() => update(stack)}
							stack={stack}
						/>
					</li>
				))}
			</ul>
			{dialog}
		</section>
	);
}

function LoadFailed({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
			<p className="text-[13px] text-foreground/60" role="status">
				{message}
			</p>
			<button className={PANEL_ACTION} onClick={onRetry} type="button">
				Try again
			</button>
		</div>
	);
}

function SharedStackRow({
	busy,
	canUpdate,
	onDelete,
	onUpdate,
	stack,
}: {
	busy: boolean;
	canUpdate: boolean;
	onDelete: () => void;
	onUpdate: () => void;
	stack: SharedStackSummary;
}) {
	const { copied, copy } = useCopy(useStackLink(stack.id));
	const path = sharedStackPath(stack.id);
	return (
		<article className="flex flex-col gap-4 rounded-2xl bg-frame p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
			<div className="min-w-0">
				<Link
					className="block truncate font-medium text-[15px] tracking-[-0.01em] hover:underline"
					href={path}
				>
					{stack.title}
				</Link>
				<p className="mt-1 text-[13px] text-foreground/60 tabular-nums">
					{stackItemCount(stack.itemCount)}
					<span aria-hidden="true" className="px-1.5 text-foreground/30">
						/
					</span>
					Updated <LocalTime format="date" value={stack.updatedAt} />
					<span aria-hidden="true" className="px-1.5 text-foreground/30">
						/
					</span>
					{stack.listed ? "Listed" : "Link only"}
				</p>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<button className={PANEL_ACTION} onClick={copy} type="button">
					{copied ? (
						<Check aria-hidden="true" className="size-3.5" />
					) : (
						<Link2 aria-hidden="true" className="size-3.5" />
					)}
					<span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
				</button>
				<Link className={PANEL_ACTION} href={path}>
					Open
					<ArrowUpRight aria-hidden="true" className="size-3.5" />
				</Link>
				<button
					className={PANEL_ACTION}
					disabled={busy || !canUpdate}
					onClick={onUpdate}
					type="button"
				>
					<RefreshCw aria-hidden="true" className="size-3.5" />
					Update from your stack
				</button>
				<button
					className={cn(PANEL_ACTION, "text-destructive")}
					disabled={busy}
					onClick={onDelete}
					type="button"
				>
					<Trash2 aria-hidden="true" className="size-3.5" />
					Delete
				</button>
			</div>
		</article>
	);
}
