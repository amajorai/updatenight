"use client";

import {
	type CatalogEntryKind,
	UPDATE_REQUEST_REASONS,
	type UpdateRequestReason,
} from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import {
	Credenza,
	CredenzaContent,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Label } from "@updatenight/ui/components/label";
import { Textarea } from "@updatenight/ui/components/textarea";
import { FlagIcon } from "lucide-react";
import { useState } from "react";
import { submitUpdateRequest } from "@/src/actions/update-request-actions";
import { ENTRY_ACTION } from "@/src/components/entry-page/entry-header";

const REASON_LABELS = {
	"outdated-info": "Outdated information",
	"wrong-pricing": "Wrong pricing",
	"broken-links": "Broken links",
	"missing-features": "Missing features or integrations",
	"incorrect-description": "Incorrect description",
	other: "Other",
} satisfies Record<UpdateRequestReason, string>;

const REASON_OPTIONS = UPDATE_REQUEST_REASONS.map((value) => ({
	value,
	label: REASON_LABELS[value],
}));

interface ToolDetailClientProps {
	entryKind: CatalogEntryKind;
	entryName: string;
	entrySlug: string;
}

export function ToolDetailClient({
	entryKind,
	entrySlug,
	entryName,
}: ToolDetailClientProps) {
	const [open, setOpen] = useState(false);
	const [reasons, setReasons] = useState<UpdateRequestReason[]>([]);
	const [comment, setComment] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [submitted, setSubmitted] = useState(false);
	const [error, setError] = useState<string | null>(null);

	function toggleReason(value: UpdateRequestReason) {
		setReasons((prev) =>
			prev.includes(value) ? prev.filter((r) => r !== value) : [...prev, value]
		);
	}

	function handleOpenChange(next: boolean) {
		if (!next) {
			setReasons([]);
			setComment("");
			setError(null);
			setSubmitted(false);
		}
		setOpen(next);
	}

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (reasons.length === 0) {
			setError("Please select at least one reason.");
			return;
		}
		setSubmitting(true);
		setError(null);
		try {
			const result = await submitUpdateRequest({
				kind: entryKind,
				slug: entrySlug,
				reasons,
				comment,
			});
			if (!result.ok) {
				setError(result.error ?? "Something went wrong. Please try again.");
				return;
			}
			setSubmitted(true);
		} catch {
			// The request never got an answer: no connection, or this tab is from
			// before a release. The text stays in the form.
			setError(
				"Your request was not sent. Please try again. If it fails again, copy your comment and reload the page."
			);
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<>
			<button
				className={ENTRY_ACTION}
				onClick={() => setOpen(true)}
				type="button"
			>
				<FlagIcon aria-hidden="true" className="size-4" />
				Request update
			</button>

			<Credenza onOpenChange={handleOpenChange} open={open}>
				<CredenzaContent className="sm:max-w-md">
					<CredenzaHeader>
						<CredenzaTitle>Request an update</CredenzaTitle>
					</CredenzaHeader>

					{submitted ? (
						<div className="space-y-4 py-2">
							<p className="text-foreground/70 text-sm">
								Thanks! We've received your request for{" "}
								<strong>{entryName}</strong> and will review it soon.
							</p>
							<Button
								onClick={() => handleOpenChange(false)}
								size="sm"
								type="button"
							>
								Done
							</Button>
						</div>
					) : (
						<form className="space-y-4" onSubmit={handleSubmit}>
							<p className="text-foreground/60 text-sm">
								What needs updating in <strong>{entryName}</strong>? Select all
								that apply.
							</p>

							<div className="space-y-2.5">
								{REASON_OPTIONS.map((opt) => (
									<div className="flex items-center gap-2.5" key={opt.value}>
										<Checkbox
											checked={reasons.includes(opt.value)}
											id={`reason-${opt.value}`}
											onCheckedChange={() => toggleReason(opt.value)}
										/>
										<Label
											className="cursor-pointer font-normal text-foreground/80 text-sm"
											htmlFor={`reason-${opt.value}`}
										>
											{opt.label}
										</Label>
									</div>
								))}
							</div>

							<div className="flex flex-col gap-1">
								<Label
									className="font-normal text-foreground/50 text-xs"
									htmlFor="update-comment"
								>
									Additional comments{" "}
									<span className="text-foreground/30">(optional)</span>
								</Label>
								<Textarea
									className="resize-y"
									id="update-comment"
									maxLength={2000}
									onChange={(e) => setComment(e.target.value)}
									placeholder="Describe what's incorrect or missing…"
									rows={3}
									value={comment}
								/>
							</div>

							{error && <p className="text-red-400 text-sm">{error}</p>}

							<CredenzaFooter className="flex-row justify-start pt-0 sm:justify-start">
								<Button disabled={submitting} size="sm" type="submit">
									{submitting ? "Submitting…" : "Submit request"}
								</Button>
								<Button
									onClick={() => handleOpenChange(false)}
									size="sm"
									type="button"
									variant="ghost"
								>
									Cancel
								</Button>
							</CredenzaFooter>
						</form>
					)}
				</CredenzaContent>
			</Credenza>
		</>
	);
}
