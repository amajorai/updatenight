"use client";

import type { FollowTopicKind } from "@updatenight/types";
import { Switch } from "@updatenight/ui/components/switch";
import { cn } from "@updatenight/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { apiDelete, apiPut } from "@/src/lib/api";
import { followDailyPath } from "@/src/lib/follows";

/**
 * The switch for the daily summary of a followed topic: one alert a day for
 * all topics together, in the channels of the account's alerts. Off until the
 * reader turns it on.
 */
export function TopicDaily({
	className,
	initial,
	kind,
	name,
	onSaved,
	targetKey,
}: {
	className?: string;
	initial: boolean;
	kind: FollowTopicKind;
	/** The topic, for screen readers on a page with several. */
	name?: string;
	onSaved?: () => void;
	targetKey: string;
}) {
	const router = useRouter();
	const [on, setOn] = useState(initial);
	const [busy, setBusy] = useState(false);

	async function change(next: boolean) {
		if (busy) {
			return;
		}
		setOn(next);
		setBusy(true);
		const path = followDailyPath(kind, targetKey);
		try {
			await (next ? apiPut(path) : apiDelete(path));
			onSaved?.();
			if (next) {
				toast.success("You get one summary a day, with your other alerts.", {
					action: {
						label: "Alerts",
						onClick: () => router.push("/account#account-alerts"),
					},
				});
			}
		} catch {
			setOn(!next);
			toast.error("Could not change the daily summary. Try again.");
		} finally {
			setBusy(false);
		}
	}

	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: the switch is the control
		<label
			className={cn(
				"inline-flex pointer-coarse:min-h-11 cursor-pointer items-center gap-2 text-[13.5px] text-foreground/60",
				className
			)}
		>
			<Switch
				aria-label={name ? `Daily summary of ${name}` : "Daily summary"}
				checked={on}
				onCheckedChange={change}
				size="sm"
			/>
			Daily summary
		</label>
	);
}
