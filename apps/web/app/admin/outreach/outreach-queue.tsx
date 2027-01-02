"use client";

import {
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Label } from "@updatenight/ui/components/label";
import { Textarea } from "@updatenight/ui/components/textarea";
import {
	type ChangeEvent,
	type FormEvent,
	useId,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	importOutreachAction,
	type OutreachImportResult,
	type OutreachPlanItem,
	type OutreachView,
	startFinderAction,
} from "./actions";
import { plural, SEGMENT_LABELS } from "./outreach-format";

// The API may ask for a second step before it does these.
const guarded = guardActions({ importOutreachAction, startFinderAction });

const MAX_CSV_CHARS = 400_000;
const SHOWN_IMPORT_ROWS = 20;

function PlanRow({ item }: { item: OutreachPlanItem }) {
	const note = item.problem ?? item.blockedBy;
	return (
		<li className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
			<div className="flex flex-wrap items-center gap-2">
				<span className="font-medium text-foreground text-sm">
					{item.project}
				</span>
				<span className="text-foreground/60 text-sm">{item.emailMasked}</span>
				<Badge>{SEGMENT_LABELS[item.segment] ?? item.segment}</Badge>
				<Badge>{item.templateId}</Badge>
			</div>
			{item.subject && (
				<p className="text-foreground text-sm">{item.subject}</p>
			)}
			{note && (
				<p className="text-amber-700 text-sm dark:text-amber-300">
					Held back: {note}
				</p>
			)}
			<p className="break-all text-foreground/60 text-xs">
				Address found on {item.emailSourceUrl}
			</p>
			{item.body && (
				<details className="text-sm">
					<summary className="cursor-pointer text-foreground/70">
						Show the email
					</summary>
					<pre className="mt-2 whitespace-pre-wrap break-words font-sans text-foreground/80 text-sm">
						{item.body}
					</pre>
				</details>
			)}
		</li>
	);
}

function ImportForm({ onChanged }: { onChanged: () => Promise<void> }) {
	const id = useId();
	const fileInput = useRef<HTMLInputElement>(null);
	const [csv, setCsv] = useState("");
	const [fileName, setFileName] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [report, setReport] = useState<OutreachImportResult | null>(null);

	const pickFile = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		// The same file can be picked again after it was changed.
		event.target.value = "";
		if (!file) {
			return;
		}
		if (file.size > MAX_CSV_CHARS) {
			setError("That file is too big. Split it into smaller files.");
			return;
		}
		setError(null);
		setFileName(file.name);
		setCsv(await file.text());
	};

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setBusy(true);
		setError(null);
		setReport(null);
		try {
			const result = await guarded.importOutreachAction(csv);
			if (result.ok) {
				setReport(result);
				setCsv("");
				setFileName("");
				toast.success(`${plural(result.queued ?? 0, "target")} queued.`);
				await onChanged();
			} else {
				setError(result.error ?? "The CSV was not imported.");
			}
		} catch {
			setError("The CSV was not imported.");
		} finally {
			setBusy(false);
		}
	};

	const rejectedRows = (report?.rows ?? []).filter(
		(row) => row.status === "rejected"
	);

	return (
		<form className="flex flex-col gap-3" onSubmit={submit}>
			<Label htmlFor={id}>Import candidates from a CSV file</Label>
			<div className="flex flex-wrap items-center gap-3">
				<input
					accept=".csv,text/csv"
					aria-hidden="true"
					className="hidden"
					onChange={pickFile}
					ref={fileInput}
					tabIndex={-1}
					type="file"
				/>
				<Button
					onClick={() => fileInput.current?.click()}
					size="sm"
					type="button"
					variant="secondary"
				>
					Choose a CSV file
				</Button>
				<span className="min-w-0 truncate text-foreground/70 text-sm">
					{fileName || "No file chosen"}
				</span>
			</div>
			<Textarea
				aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
				aria-invalid={error ? true : undefined}
				className="min-h-28 font-mono text-xs"
				id={id}
				maxLength={MAX_CSV_CHARS}
				onChange={(event) => setCsv(event.target.value)}
				value={csv}
			/>
			<p className="text-foreground/60 text-xs" id={`${id}-hint`}>
				Needs the columns segment, project, greeting, email, email_source_url,
				email_source_text, contact_purpose and found_via, at most 100 rows. Each
				row goes through every check before it is queued. Importing sends
				nothing.
			</p>
			{error && (
				<p className="text-destructive text-sm" id={`${id}-error`} role="alert">
					{error}
				</p>
			)}
			<div>
				<Button disabled={busy || csv.trim() === ""} size="sm" type="submit">
					{busy ? "Importing" : "Import"}
				</Button>
			</div>
			{report && (
				<div className="flex flex-col gap-1 text-sm">
					<p className="text-foreground">
						{plural(report.queued ?? 0, "row")} queued, {report.rejected ?? 0}{" "}
						rejected.
					</p>
					{rejectedRows.slice(0, SHOWN_IMPORT_ROWS).map((row) => (
						<p className="text-foreground/70" key={row.row}>
							Line {row.row}: {row.reason ?? "rejected"}
						</p>
					))}
				</div>
			)}
		</form>
	);
}

/** The queue, as a dry run of the next send day, and the ways to fill it. */
export function OutreachQueue({
	onChanged,
	view,
}: {
	onChanged: () => Promise<void>;
	view: OutreachView;
}) {
	const [starting, setStarting] = useState(false);
	const [importing, setImporting] = useState(false);

	const startFinder = async () => {
		setStarting(true);
		try {
			const result = await guarded.startFinderAction();
			if (result.ok) {
				toast.success("The finder started. Its result shows in the log.");
				await onChanged();
			} else {
				toast.error(result.error ?? "The finder did not start.");
			}
		} catch {
			toast.error("The finder did not start.");
		} finally {
			setStarting(false);
		}
	};

	return (
		<AdminSection
			action={
				<>
					<Button
						onClick={() => setImporting((open) => !open)}
						size="sm"
						variant="ghost"
					>
						{importing ? "Close import" : "Import CSV"}
					</Button>
					<Button
						disabled={starting || view.finderRunning}
						onClick={startFinder}
						size="sm"
						variant="secondary"
					>
						{view.finderRunning ? "Finding" : "Find targets"}
					</Button>
				</>
			}
			description={`${plural(view.queuedTotal, "target")} queued. Below is the next send day as a dry run: nothing here has been sent.`}
			title="Queue"
		>
			{importing && (
				<AdminPanel>
					<ImportForm onChanged={onChanged} />
				</AdminPanel>
			)}
			{view.plan.length === 0 ? (
				<EmptyState title="Nothing is queued" />
			) : (
				<AdminPanel>
					<ul className="flex flex-col divide-y divide-border">
						{view.plan.map((item) => (
							<PlanRow item={item} key={item.id} />
						))}
					</ul>
				</AdminPanel>
			)}
		</AdminSection>
	);
}
