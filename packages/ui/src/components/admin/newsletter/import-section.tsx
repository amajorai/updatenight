"use client";

import type { SubscriberImportResult } from "@updatenight/types/newsletter";
import {
	AdminNotice,
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useId, useRef, useState } from "react";
import type { ImportWriteResult, NewsletterApi } from "./newsletter-api";
import { importSummary } from "./newsletter-format";
import { useNewsletterWrite } from "./newsletter-parts";

/** The largest file the API takes (8 MB); checked here first to say so early. */
const MAX_FILE_BYTES = 8 * 1024 * 1024;

type ImportSource = "admin" | "substack";

/**
 * Adds readers from the Substack export (pasted or picked as a file, read
 * in the browser) and from the site's old "Get the digest" list.
 */
export function ImportSection({ api }: { api: NewsletterApi }) {
	const ids = { text: useId(), file: useId(), source: useId() };
	const fileRef = useRef<HTMLInputElement>(null);
	const [text, setText] = useState("");
	const [fileName, setFileName] = useState<string | null>(null);
	const [source, setSource] = useState<ImportSource>("substack");
	const [result, setResult] = useState<SubscriberImportResult | null>(null);
	const [fileError, setFileError] = useState<string | null>(null);
	const { busy, run } = useNewsletterWrite();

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

	async function runImport(
		name: string,
		request: () => Promise<ImportWriteResult>
	) {
		setResult(null);
		await run(
			name,
			async () => {
				const answer = await request();
				if (answer.ok && answer.result) {
					setResult(answer.result);
				}
				return answer;
			},
			{ failure: "The import did not work", success: "Import done" }
		);
	}

	async function importText() {
		await runImport("file", () => api.importCsv(text, source));
	}

	function clear() {
		setText("");
		setFileName(null);
		setFileError(null);
		if (fileRef.current) {
			fileRef.current.value = "";
		}
	}

	return (
		<AdminSection
			description="New addresses join as confirmed readers of the weekly. An address already on the list stays as it is, so nobody who unsubscribed is brought back."
			title="Import"
		>
			<AdminPanel className="flex flex-col gap-4">
				<div className="flex flex-col gap-2">
					<Label htmlFor={ids.file}>Substack subscriber export</Label>
					<input
						accept=".csv,text/csv,text/plain"
						className="text-[14px] text-foreground/70 file:mr-3 file:rounded-full file:border-0 file:bg-background file:px-3 file:py-1.5 file:font-medium file:text-foreground file:text-sm"
						id={ids.file}
						onChange={(event) => pickFile(event.target.files?.[0])}
						ref={fileRef}
						type="file"
					/>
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
						placeholder={"email,created_at\nann@example.com,2024-03-01"}
						spellCheck={false}
						value={text}
					/>
				</div>
				<div className="flex flex-wrap items-end gap-3">
					<div className="flex flex-col gap-2">
						<Label htmlFor={ids.source}>The list came from</Label>
						<NativeSelect
							id={ids.source}
							onChange={(event) =>
								setSource(event.target.value as ImportSource)
							}
							value={source}
						>
							<NativeSelectOption value="substack">Substack</NativeSelectOption>
							<NativeSelectOption value="admin">
								Somewhere else
							</NativeSelectOption>
						</NativeSelect>
					</div>
					<Button
						disabled={busy !== null || text.trim() === ""}
						onClick={importText}
						size="sm"
					>
						{busy === "file" ? "Importing…" : "Import readers"}
					</Button>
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
			</AdminPanel>
			<AdminPanel className="flex flex-wrap items-center justify-between gap-4">
				<p className="max-w-xl text-[15px] text-foreground/70 leading-relaxed">
					The old &ldquo;Get the digest&rdquo; form of the site kept addresses
					in a waitlist. Importing it again adds only the new ones.
				</p>
				<Button
					disabled={busy !== null}
					onClick={() => runImport("waitlist", api.importWaitlist)}
					size="sm"
					variant="secondary"
				>
					{busy === "waitlist" ? "Importing…" : "Import the old digest list"}
				</Button>
			</AdminPanel>
			{result && (
				<AdminNotice tone={result.imported > 0 ? "success" : "neutral"}>
					{importSummary(result)}
				</AdminNotice>
			)}
		</AdminSection>
	);
}
