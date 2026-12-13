"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
	CredenzaTrigger,
} from "@updatenight/ui/components/credenza";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import type { Notifier } from "@updatenight/ui/lib/notifier";
import {
	type ComponentType,
	type ReactElement,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";

export interface OgPreview {
	ogDescription: string | null;
	ogImage: string | null;
	ogTitle: string | null;
}

export type ToolRequestKind = "mcp" | "skill" | "tool";

const KIND_OPTIONS: { label: string; value: ToolRequestKind }[] = [
	{ label: "Tool", value: "tool" },
	{ label: "MCP server", value: "mcp" },
	{ label: "Agent skill", value: "skill" },
];

export interface ToolRequestInput {
	kind?: ToolRequestKind;
	name?: string;
	note?: string;
	ogDescription?: string | null;
	ogImage?: string | null;
	ogTitle?: string | null;
	url: string;
}

/**
 * A request the API turned down without an error page: the link is listed
 * already or waits for review. The dialog shows it and stays open.
 */
export interface ToolRequestRefusal {
	/** The listed entry the link repeats. */
	entry?: { href: string; name: string };
	refused: string;
}

export function isRefusal(value: unknown): value is ToolRequestRefusal {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { refused?: unknown }).refused === "string"
	);
}

/** Wraps the dialog's form, for example to ask a visitor to sign in first. */
export type RequestToolGate = ComponentType<{
	children: ReactNode;
	close: () => void;
}>;

export interface RequestToolDialogProps {
	/** Return false to stop a submit (for example when offline). */
	canSubmit?: () => boolean;
	fetchPreview: (url: string) => Promise<OgPreview>;
	/** Shown above the footer (for example a connection notice). */
	footerNotice?: ReactNode;
	/** Wraps the submit failure message (for example to mention being offline). */
	formatSubmitError?: (message: string) => string;
	Gate?: RequestToolGate;
	notify: Notifier;
	/** False disables the submit button. Defaults to true. */
	online?: boolean;
	/** Answers a ToolRequestRefusal when the API turned the link down. */
	submitRequest: (input: ToolRequestInput) => Promise<unknown>;
	triggerClassName?: string;
	triggerLabel?: string;
	/** Element the trigger renders as (base-ui render prop). */
	triggerRender?: ReactElement;
}

const EMPTY_PREVIEW: OgPreview = {
	ogTitle: null,
	ogDescription: null,
	ogImage: null,
};

const DEFAULT_TRIGGER_CLASS =
	"cursor-pointer rounded-sm text-left outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

export function isValidUrl(value: string): boolean {
	try {
		const parsed = new URL(value);
		return parsed.protocol === "http:" || parsed.protocol === "https:";
	} catch {
		return false;
	}
}

function OpenGate({ children }: { children: ReactNode }) {
	return children;
}

const FIELD_LABEL = "font-medium text-foreground/70 text-sm";

export function RequestToolDialog({
	canSubmit,
	fetchPreview,
	footerNotice,
	formatSubmitError,
	Gate = OpenGate,
	notify,
	online = true,
	submitRequest,
	triggerClassName,
	triggerLabel = "Request a tool",
	triggerRender,
}: RequestToolDialogProps) {
	const [open, setOpen] = useState(false);
	const [url, setUrl] = useState("");
	const [note, setNote] = useState("");
	const [name, setName] = useState("");
	const [kind, setKind] = useState<ToolRequestKind>("tool");
	const [refusal, setRefusal] = useState<ToolRequestRefusal | null>(null);
	const [preview, setPreview] = useState<OgPreview | null>(null);
	const [previewing, setPreviewing] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const fetchPreviewRef = useRef(fetchPreview);
	fetchPreviewRef.current = fetchPreview;

	useEffect(() => {
		if (!open) {
			setUrl("");
			setNote("");
			setName("");
			setKind("tool");
			setRefusal(null);
			setPreview(null);
			setPreviewing(false);
		}
	}, [open]);

	useEffect(() => {
		if (debounceRef.current) {
			clearTimeout(debounceRef.current);
		}

		setRefusal(null);
		if (!isValidUrl(url)) {
			setPreview(null);
			return;
		}

		setPreviewing(true);
		debounceRef.current = setTimeout(async () => {
			try {
				setPreview(await fetchPreviewRef.current(url));
			} catch {
				setPreview(EMPTY_PREVIEW);
			} finally {
				setPreviewing(false);
			}
		}, 600);

		return () => {
			if (debounceRef.current) {
				clearTimeout(debounceRef.current);
			}
		};
	}, [url]);

	async function handleSubmit() {
		if (!isValidUrl(url)) {
			notify.error("Please enter a valid URL.");
			return;
		}
		if (canSubmit && !canSubmit()) {
			return;
		}
		setSubmitting(true);
		try {
			const answer = await submitRequest({
				url,
				kind,
				name: name.trim() || undefined,
				ogTitle: preview?.ogTitle,
				ogDescription: preview?.ogDescription,
				ogImage: preview?.ogImage,
				note: note.trim() || undefined,
			});
			if (isRefusal(answer)) {
				setRefusal(answer);
				return;
			}
			notify.success("Request sent", "An admin reviews it next.");
			setOpen(false);
		} catch {
			const message = "Failed to submit. Please try again.";
			notify.error(formatSubmitError ? formatSubmitError(message) : message);
		} finally {
			setSubmitting(false);
		}
	}

	const hasPreview =
		preview && (preview.ogTitle || preview.ogDescription || preview.ogImage);

	return (
		<Credenza onOpenChange={setOpen} open={open}>
			<CredenzaTrigger
				className={
					triggerRender
						? undefined
						: (triggerClassName ?? DEFAULT_TRIGGER_CLASS)
				}
				render={triggerRender}
			>
				{triggerLabel}
			</CredenzaTrigger>
			<CredenzaContent className="sm:max-w-lg">
				<CredenzaHeader>
					<CredenzaTitle>Request a tool</CredenzaTitle>
					<CredenzaDescription>
						Paste a link to a tool, MCP server or agent skill you want in the
						directory. An admin reviews every request.
					</CredenzaDescription>
				</CredenzaHeader>

				<Gate close={() => setOpen(false)}>
					<div className="flex flex-col gap-3">
						<div className="flex flex-col gap-1.5">
							<label className={FIELD_LABEL} htmlFor="request-url">
								URL
							</label>
							<Input
								autoComplete="off"
								id="request-url"
								onChange={(e) => setUrl(e.target.value)}
								placeholder="https://example.com"
								type="url"
								value={url}
							/>
						</div>

						{previewing && (
							<div className="h-20 animate-pulse rounded-2xl bg-foreground/[0.03]" />
						)}

						{!previewing && hasPreview && (
							<div className="flex gap-3 rounded-2xl bg-foreground/[0.03] p-3 ring-1 ring-foreground/5">
								{preview.ogImage && (
									// biome-ignore lint/correctness/useImageSize: dynamic external og:image URL; dimensions set via className
									<img
										alt={preview.ogTitle ?? "Preview"}
										className="h-16 w-28 flex-shrink-0 rounded-xl object-cover"
										src={preview.ogImage}
									/>
								)}
								<div className="flex min-w-0 flex-col gap-1">
									{preview.ogTitle && (
										<p className="truncate font-medium text-sm leading-tight">
											{preview.ogTitle}
										</p>
									)}
									{preview.ogDescription && (
										<p className="line-clamp-2 text-foreground/50 text-xs leading-snug">
											{preview.ogDescription}
										</p>
									)}
								</div>
							</div>
						)}

						<div className="grid gap-3 sm:grid-cols-[1fr_auto]">
							<div className="flex min-w-0 flex-col gap-1.5">
								<label className={FIELD_LABEL} htmlFor="request-name">
									Name{" "}
									<span className="font-normal text-foreground/30">
										(optional)
									</span>
								</label>
								<Input
									id="request-name"
									maxLength={80}
									onChange={(e) => setName(e.target.value)}
									placeholder={preview?.ogTitle ?? "Example"}
									value={name}
								/>
							</div>
							<div className="flex flex-col gap-1.5">
								<label className={FIELD_LABEL} htmlFor="request-kind">
									Type
								</label>
								<NativeSelect
									className="w-full sm:w-40"
									id="request-kind"
									onChange={(e) => setKind(e.target.value as ToolRequestKind)}
									value={kind}
								>
									{KIND_OPTIONS.map((option) => (
										<NativeSelectOption key={option.value} value={option.value}>
											{option.label}
										</NativeSelectOption>
									))}
								</NativeSelect>
							</div>
						</div>

						<div className="flex flex-col gap-1.5">
							<label className={FIELD_LABEL} htmlFor="request-note">
								Note{" "}
								<span className="font-normal text-foreground/30">
									(optional)
								</span>
							</label>
							<Input
								id="request-note"
								maxLength={300}
								onChange={(e) => setNote(e.target.value)}
								placeholder="Why should this be added?"
								value={note}
							/>
						</div>

						{refusal && (
							<p
								className="rounded-2xl bg-foreground/[0.04] px-3 py-2 text-sm"
								role="status"
							>
								{refusal.refused}
								{refusal.entry && (
									<>
										{" "}
										<a
											className="font-medium underline underline-offset-3"
											href={refusal.entry.href}
										>
											See {refusal.entry.name}
										</a>
										.
									</>
								)}
							</p>
						)}
					</div>

					{footerNotice}

					<CredenzaFooter showCloseButton>
						<Button
							disabled={!(isValidUrl(url) && online) || submitting}
							onClick={handleSubmit}
						>
							{submitting ? "Submitting…" : "Submit request"}
						</Button>
					</CredenzaFooter>
				</Gate>
			</CredenzaContent>
		</Credenza>
	);
}
