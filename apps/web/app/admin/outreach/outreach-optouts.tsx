"use client";

import {
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import { type OutreachSuppression, suppressOutreachAction } from "./actions";
import { plural, SUPPRESS_REASON_OPTIONS } from "./outreach-format";

// The API may ask for a second step before it does these.
const guarded = guardActions({ suppressOutreachAction });

const REASON_LABELS: Record<string, string> = {
	angry: "Angry reply",
	bounce: "Bounced",
	complaint: "Spam complaint",
	legal: "Legal request",
	manual: "Added by hand",
	"opt-out": "Opted out",
	"where-from": "Asked where we found them",
};

function SuppressForm({ onChanged }: { onChanged: () => Promise<void> }) {
	const id = useId();
	const [value, setValue] = useState("");
	const [reason, setReason] = useState<string>("manual");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			const result = await guarded.suppressOutreachAction(value, reason);
			if (result.ok) {
				setValue("");
				toast.success("Added to the opt-outs.");
				await onChanged();
			} else {
				setError(result.error ?? "That was not added to the opt-outs.");
			}
		} catch {
			setError("That was not added to the opt-outs.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<form className="flex flex-col gap-3" onSubmit={submit}>
			<div className="grid gap-3 sm:grid-cols-[1fr_auto]">
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-value`}>Address or domain</Label>
					<Input
						aria-describedby={error ? `${id}-error` : undefined}
						aria-invalid={error ? true : undefined}
						autoCapitalize="none"
						autoComplete="off"
						id={`${id}-value`}
						maxLength={320}
						minLength={3}
						onChange={(event) => setValue(event.target.value)}
						required
						spellCheck={false}
						value={value}
					/>
				</div>
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-reason`}>Why</Label>
					<NativeSelect
						className="w-full"
						id={`${id}-reason`}
						onChange={(event) => setReason(event.target.value)}
						value={reason}
					>
						{SUPPRESS_REASON_OPTIONS.map((option) => (
							<NativeSelectOption key={option.value} value={option.value}>
								{option.label}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
			</div>
			{error && (
				<p className="text-destructive text-sm" id={`${id}-error`} role="alert">
					{error}
				</p>
			)}
			<div>
				<Button disabled={busy} size="sm" type="submit">
					{busy ? "Adding" : "Never email"}
				</Button>
			</div>
		</form>
	);
}

/** Addresses and domains that never get email; none can be removed here. */
export function OutreachOptOuts({
	onChanged,
	suppressions,
	total,
}: {
	onChanged: () => Promise<void>;
	suppressions: OutreachSuppression[];
	total: number;
}) {
	return (
		<AdminSection
			description={`${plural(total, "entry", "entries")}. Nothing is ever sent to these addresses and domains. Every email says to reply "no thanks" to stop, and a reply like that lands here on its own.`}
			title="Opt-outs"
		>
			<AdminPanel>
				<SuppressForm onChanged={onChanged} />
			</AdminPanel>
			{suppressions.length === 0 ? (
				<EmptyState title="No opt-outs yet" />
			) : (
				<AdminPanel>
					<ul className="flex flex-col divide-y divide-border">
						{suppressions.map((entry) => (
							<li
								className="flex flex-wrap items-center gap-2 py-3 first:pt-0 last:pb-0"
								key={`${entry.kind}:${entry.masked}:${entry.at}`}
							>
								<span className="min-w-0 break-all text-foreground text-sm">
									{entry.masked}
								</span>
								<Badge variant="outline">
									{entry.kind === "domain" ? "Domain" : "Address"}
								</Badge>
								<span className="text-foreground/60 text-sm">
									{REASON_LABELS[entry.reason] ?? entry.reason}
								</span>
								<span className="ml-auto text-foreground/60 text-xs">
									<LocalTime
										fallback="Never"
										format="shortDateTime"
										value={entry.at}
									/>
								</span>
							</li>
						))}
					</ul>
				</AdminPanel>
			)}
		</AdminSection>
	);
}
