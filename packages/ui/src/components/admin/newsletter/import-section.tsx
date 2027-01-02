"use client";

import type { ImportMailChoice } from "@updatenight/types/newsletter";
import {
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Label } from "@updatenight/ui/components/label";
import { SelectField } from "@updatenight/ui/components/select-field";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useId, useRef, useState } from "react";
import { ImportResultView, useImportSteps } from "./import-steps";
import type { NewsletterApi } from "./newsletter-api";
import { plural } from "./newsletter-format";

/** The largest file the API takes (8 MB); checked here first to say so early. */
const MAX_FILE_BYTES = 8 * 1024 * 1024;

type ImportSource = "admin" | "substack";

const SOURCE_OPTIONS: { label: string; value: ImportSource }[] = [
	{ label: "Substack", value: "substack" },
	{ label: "Somewhere else", value: "admin" },
];

/**
 * Adds readers from the Substack export (picked as a file and read in the
 * browser, or pasted). Every file is checked first in a dry run that shows
 * what the import would do; only then can it be written.
 */
function FileImport({ api }: { api: NewsletterApi }) {
	const ids = { text: useId(), file: useId(), source: useId(), mail: useId() };
	const fileRef = useRef<HTMLInputElement>(null);
	const [text, setText] = useState("");
	const [fileName, setFileName] = useState<string | null>(null);
	const [source, setSource] = useState<ImportSource>("substack");
	const [mail, setMail] = useState<ImportMailChoice>("none");
	const [fileError, setFileError] = useState<string | null>(null);
	const { busy, done, dryResult, step } = useImportSteps(
		`${source}:${mail}:${text}`
	);

	async function pickFile(file: File | undefined) {
		setFileError(null);
		if (!file) {
			return;
		}
		if (file.size > MAX_FILE_BYTES) {
			setFileError(
				"The file is larger than 8 MB: split it and import the parts."
			);
			return;
		}
		setText(await file.text());
		setFileName(file.name);
	}

	function clear() {
		setText("");
		setFileName(null);
		setFileError(null);
		if (fileRef.current) {
			fileRef.current.value = "";
		}
	}

	const request = (dryRun: boolean) => () =>
		api.importCsv({ csv: text, source, mail, dryRun });
	const empty = text.trim() === "";

	return (
		<AdminPanel className="flex flex-col gap-4">
			<div className="flex flex-col gap-2">
				<Label htmlFor={ids.file}>Substack subscriber export</Label>
				<p className="text-[13.5px] text-foreground/60">
					The email_list CSV of Substack&rsquo;s export (Settings, Exports). Its
					email_disabled column marks readers who unsubscribed or bounced: they
					are kept from all email.
				</p>
				<input
					accept=".csv,text/csv,text/plain"
					aria-label="Substack subscriber export file"
					hidden
					onChange={(event) => pickFile(event.target.files?.[0])}
					ref={fileRef}
					type="file"
				/>
				<Button
					className="w-fit"
					id={ids.file}
					onClick={() => fileRef.current?.click()}
					size="sm"
					type="button"
					variant="outline"
				>
					{fileName ? `Picked: ${fileName}` : "Choose a file"}
				</Button>
				{fileError && (
					<p className="text-[14px] text-destructive" role="alert">
						{fileError}
					</p>
				)}
			</div>
			<div className="flex flex-col gap-2">
				<Label htmlFor={ids.text}>
					{fileName
						? `Read from ${fileName}`
						: "Or paste the CSV, or one address per line"}
				</Label>
				<Textarea
					className="min-h-32 bg-background font-mono text-[13px]"
					id={ids.text}
					onChange={(event) => {
						setText(event.target.value);
						setFileName(null);
					}}
					placeholder={
						"email,active_subscription,expiry,plan,email_disabled,created_at,first_payment_at"
					}
					spellCheck={false}
					value={text}
				/>
			</div>
			<div className="flex flex-wrap items-end gap-x-6 gap-y-3">
				<div className="flex flex-col gap-2">
					<Label htmlFor={ids.source}>The list came from</Label>
					<SelectField
						className="min-w-44"
						id={ids.source}
						onValueChange={setSource}
						options={SOURCE_OPTIONS}
						value={source}
					/>
				</div>
				<div className="flex max-w-md items-start gap-2.5 pb-1.5">
					<Checkbox
						checked={mail === "confirm"}
						id={ids.mail}
						onCheckedChange={(checked) => setMail(checked ? "confirm" : "none")}
					/>
					<Label className="font-normal leading-snug" htmlFor={ids.mail}>
						Email each new reader a confirmation link for this run. They join
						only after they click it. Left off, nobody gets an email.
					</Label>
				</div>
			</div>
			<div className="flex flex-wrap items-center gap-3">
				<Button
					disabled={busy !== null || empty}
					onClick={() => step("check", true, request(true))}
					size="sm"
					variant={dryResult ? "secondary" : "default"}
				>
					{busy === "check" ? "Checking…" : "Check the file (dry run)"}
				</Button>
				{dryResult && (
					<Button
						disabled={busy !== null}
						onClick={() => step("import", false, request(false))}
						size="sm"
					>
						{busy === "import"
							? "Importing…"
							: `Import ${plural(dryResult.added, "new reader")}`}
					</Button>
				)}
				{text !== "" && (
					<Button
						disabled={busy !== null}
						onClick={clear}
						size="sm"
						variant="ghost"
					>
						Clear
					</Button>
				)}
			</div>
			{dryResult && <ImportResultView result={dryResult} />}
			{done && <ImportResultView result={done} />}
		</AdminPanel>
	);
}

/**
 * Asks the addresses of the site's old "Get the digest" form to confirm,
 * checked first. That form took any address without a confirmation, so its
 * import never makes a reader: each new address gets one confirmation email.
 */
function WaitlistImport({ api }: { api: NewsletterApi }) {
	const { busy, done, dryResult, step } = useImportSteps("waitlist");
	return (
		<AdminPanel className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-4">
				<p className="max-w-xl text-[15px] text-foreground/70 leading-relaxed">
					The old &ldquo;Get the digest&rdquo; form of the site kept addresses
					in a waitlist. Nobody on it confirmed their address, so each new one
					gets one confirmation email and nothing else. An address joins only
					after its owner clicks the link. Addresses already on the list stay as
					they are and get no email.
				</p>
				<div className="flex flex-wrap gap-2">
					<Button
						disabled={busy !== null}
						onClick={() =>
							step("waitlist-check", true, () => api.importWaitlist(true))
						}
						size="sm"
						variant="secondary"
					>
						{busy === "waitlist-check"
							? "Checking…"
							: "Check the old digest list"}
					</Button>
					{dryResult && (
						<Button
							disabled={busy !== null}
							onClick={() =>
								step("waitlist", false, () => api.importWaitlist(false))
							}
							size="sm"
						>
							{busy === "waitlist"
								? "Queueing…"
								: `Send ${plural(dryResult.confirmationsQueued, "confirmation email")}`}
						</Button>
					)}
				</div>
			</div>
			{dryResult && <ImportResultView result={dryResult} />}
			{done && <ImportResultView result={done} />}
		</AdminPanel>
	);
}

export function ImportSection({ api }: { api: NewsletterApi }) {
	return (
		<AdminSection
			description="New addresses of a file join as readers of the weekly, never as accounts. An address already on the list stays as it is, so nobody who unsubscribed is brought back."
			title="Import"
		>
			<FileImport api={api} />
			<WaitlistImport api={api} />
		</AdminSection>
	);
}
