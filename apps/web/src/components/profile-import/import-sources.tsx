"use client";

import { GithubMark } from "@updatenight/icons/github";
import { Input } from "@updatenight/ui/components/input";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { Textarea } from "@updatenight/ui/components/textarea";
import { cn } from "@updatenight/ui/lib/utils";
import { FileText, Link2 } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useRef } from "react";
import {
	PANEL_ACTION,
	PANEL_FIELD,
} from "@/src/components/gallery/gallery-classes";
import { formText } from "@/src/lib/form-values";
import { type ImportSource, linksOf } from "@/src/lib/profile-import";
import type { ProfileImport, SourceNote } from "./use-profile-import";

const SOURCE_PANEL = "rounded-2xl bg-frame p-4";
const HINT = "text-[13px] text-foreground/60 leading-relaxed";

/** What the source said, read out when it changes. */
function Note({ note, source }: { note: SourceNote | null; source: string }) {
	const shown = note?.source === source ? note : null;
	return (
		<p
			aria-live="polite"
			className={cn(
				"break-words text-[13px]",
				shown && "mt-2.5",
				shown?.isProblem ? "text-destructive" : "text-foreground/60"
			)}
		>
			{shown?.text}
		</p>
	);
}

function Source({
	children,
	icon,
	note,
	source,
	title,
}: {
	children: ReactNode;
	icon: ReactNode;
	note: SourceNote | null;
	source: ImportSource;
	title: string;
}) {
	return (
		<section aria-label={title} className={SOURCE_PANEL}>
			<h2 className="flex items-center gap-2 font-medium text-[14px]">
				{icon}
				{title}
			</h2>
			{children}
			<Note note={note} source={source} />
		</section>
	);
}

type SourceProps = Pick<ProfileImport, "note" | "reading">;

function GithubSource({
	linked,
	note,
	onRead,
	reading,
}: SourceProps & {
	linked: boolean;
	onRead: (username?: string) => void;
}) {
	const label = reading === "github" ? "Reading..." : "Read GitHub";
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		onRead(formText(new FormData(event.currentTarget), "username"));
	}
	return (
		<Source
			icon={<GithubMark aria-hidden="true" className="size-4" />}
			note={note}
			source="github"
			title="GitHub"
		>
			{linked ? (
				<div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
					<p className={HINT}>Your public profile and repositories.</p>
					<button
						className={PANEL_ACTION}
						disabled={reading !== null}
						onClick={() => onRead()}
						type="button"
					>
						{label}
					</button>
				</div>
			) : (
				<>
					<form className="mt-2.5 flex gap-2" onSubmit={submit}>
						<Input
							aria-label="GitHub username"
							autoCapitalize="none"
							autoCorrect="off"
							className={PANEL_FIELD}
							maxLength={39}
							name="username"
							placeholder="GitHub username"
							required
							spellCheck={false}
						/>
						<button
							className={cn(PANEL_ACTION, "h-10")}
							disabled={reading !== null}
							type="submit"
						>
							{label}
						</button>
					</form>
					<p className={cn(HINT, "mt-2")}>
						To add your repositories too,{" "}
						<Link className="underline underline-offset-4" href="/account">
							connect GitHub
						</Link>{" "}
						to your account.
					</p>
				</>
			)}
		</Source>
	);
}

function LinksSource({
	note,
	onRead,
	reading,
}: SourceProps & { onRead: (links: string[]) => void }) {
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		onRead(linksOf(formText(new FormData(event.currentTarget), "links")));
	}
	return (
		<Source
			icon={<Link2 aria-hidden="true" className="size-4" />}
			note={note}
			source="links"
			title="Links"
		>
			<form className="mt-2.5" onSubmit={submit}>
				<Textarea
					aria-label="Links to your site or work"
					autoCapitalize="none"
					autoCorrect="off"
					className="min-h-16 bg-background dark:bg-background"
					name="links"
					placeholder="https://"
					spellCheck={false}
				/>
				<div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
					<p className={HINT}>Your site or things you made, up to 5.</p>
					<button
						className={PANEL_ACTION}
						disabled={reading !== null}
						type="submit"
					>
						{reading === "links" ? "Reading..." : "Read links"}
					</button>
				</div>
			</form>
		</Source>
	);
}

function ResumeSource({
	note,
	onRead,
	reading,
}: SourceProps & { onRead: (file: File) => void }) {
	const input = useRef<HTMLInputElement>(null);
	return (
		<Source
			icon={<FileText aria-hidden="true" className="size-4" />}
			note={note}
			source="resume"
			title="Resume"
		>
			<div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
				<p className={HINT}>PDF or text, up to 2 MB. We do not keep it.</p>
				<button
					className={PANEL_ACTION}
					disabled={reading !== null}
					onClick={() => input.current?.click()}
					type="button"
				>
					{reading === "resume" ? "Reading..." : "Choose file"}
				</button>
				<input
					accept=".pdf,.txt,application/pdf,text/plain"
					aria-hidden="true"
					className="hidden"
					onChange={(event) => {
						const file = event.target.files?.[0];
						// Picking the same file again after a problem must still count.
						event.target.value = "";
						if (file) {
							onRead(file);
						}
					}}
					ref={input}
					tabIndex={-1}
					type="file"
				/>
			</div>
		</Source>
	);
}

/** Where an import can read from. The resume shows only when it is on. */
export function ImportSources({
	profileImport,
}: {
	profileImport: Pick<
		ProfileImport,
		"note" | "readGithub" | "reading" | "readLinks" | "readResume" | "status"
	>;
}) {
	const { note, reading, status } = profileImport;
	return (
		<div className="space-y-2.5">
			{status ? (
				<GithubSource
					linked={status.github.linked}
					note={note}
					onRead={profileImport.readGithub}
					reading={reading}
				/>
			) : (
				<Skeleton className="h-[8.5rem]" />
			)}
			<LinksSource
				note={note}
				onRead={profileImport.readLinks}
				reading={reading}
			/>
			{status?.resume && (
				<ResumeSource
					note={note}
					onRead={profileImport.readResume}
					reading={reading}
				/>
			)}
		</div>
	);
}
