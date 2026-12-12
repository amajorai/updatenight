import { FlagIcon } from "lucide-react";
import * as React from "react";
import { submitUpdateRequest } from "@/lib/update-request-actions";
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

const REASON_OPTIONS: { value: string; label: string }[] = [
	{ value: "outdated-info", label: "Outdated information" },
	{ value: "wrong-pricing", label: "Wrong pricing" },
	{ value: "broken-links", label: "Broken links" },
	{ value: "missing-features", label: "Missing features or integrations" },
	{ value: "incorrect-description", label: "Incorrect description" },
	{ value: "other", label: "Other" },
];

interface RequestUpdateButtonProps {
	entryId: string;
	entryName: string;
}

export function RequestUpdateButton({
	entryId,
	entryName,
}: RequestUpdateButtonProps) {
	const [open, setOpen] = React.useState(false);
	const [reasons, setReasons] = React.useState<string[]>([]);
	const [comment, setComment] = React.useState("");
	const [submitting, setSubmitting] = React.useState(false);
	const [submitted, setSubmitted] = React.useState(false);
	const [error, setError] = React.useState<string | null>(null);

	function toggleReason(value: string) {
		setReasons((prev) =>
			prev.includes(value) ? prev.filter((r) => r !== value) : [...prev, value],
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
			const result = await submitUpdateRequest({ data: { entryId, reasons, comment } });
			if (!result.ok) {
				setError(result.error ?? "Something went wrong. Please try again.");
				return;
			}
			setSubmitted(true);
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<>
			<Button
				onClick={() => setOpen(true)}
				size="sm"
				type="button"
				variant="ghost"
				className="text-foreground/50 hover:text-foreground"
			>
				<FlagIcon className="mr-1.5 size-3.5" />
				Request update
			</Button>

			<Credenza open={open} onOpenChange={handleOpenChange}>
				<CredenzaContent className="sm:max-w-md">
					<CredenzaHeader>
						<CredenzaTitle>Request an update</CredenzaTitle>
					</CredenzaHeader>

					{submitted ? (
						<div className="space-y-4 py-2">
							<p className="text-sm text-foreground/70">
								Thanks! We've received your request for{" "}
								<strong>{entryName}</strong> and will review it soon.
							</p>
							<Button onClick={() => handleOpenChange(false)} size="sm" type="button">
								Done
							</Button>
						</div>
					) : (
						<form className="space-y-4" onSubmit={handleSubmit}>
							<p className="text-sm text-foreground/60">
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
											className="cursor-pointer text-sm font-normal text-foreground/80"
											htmlFor={`reason-${opt.value}`}
										>
											{opt.label}
										</Label>
									</div>
								))}
							</div>

							<div className="flex flex-col gap-1">
								<Label
									className="text-xs font-normal text-foreground/50"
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

							{error && (
								<p className="text-sm text-red-400">{error}</p>
							)}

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
