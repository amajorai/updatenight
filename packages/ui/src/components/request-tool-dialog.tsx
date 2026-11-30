"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@updatenight/ui/components/dialog";
import { Input } from "@updatenight/ui/components/input";
import {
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

export interface ToolRequestInput {
	note?: string;
	ogDescription?: string | null;
	ogImage?: string | null;
	ogTitle?: string | null;
	url: string;
}

/** Toast calls; each app passes its own toast library. */
export interface RequestToolNotifier {
	error: (title: string) => void;
	success: (title: string, description: string) => void;
}

export interface RequestToolDialogProps {
	/** Return false to stop a submit (for example when offline). */
	canSubmit?: () => boolean;
	fetchPreview: (url: string) => Promise<OgPreview>;
	/** Shown above the footer (for example a connection notice). */
	footerNotice?: ReactNode;
	/** Wraps the submit failure message (for example to mention being offline). */
	formatSubmitError?: (message: string) => string;
	notify: RequestToolNotifier;
	/** False disables the submit button. Defaults to true. */
	online?: boolean;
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

export function RequestToolDialog({
	canSubmit,
	fetchPreview,
	footerNotice,
	formatSubmitError,
	notify,
	online = true,
	submitRequest,
	triggerClassName,
	triggerLabel = "Submit a tool",
	triggerRender,
}: RequestToolDialogProps) {
	const [open, setOpen] = useState(false);
	const [url, setUrl] = useState("");
	const [note, setNote] = useState("");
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
			setPreview(null);
			setPreviewing(false);
		}
	}, [open]);

	useEffect(() => {
		if (debounceRef.current) {
			clearTimeout(debounceRef.current);
		}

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
			await submitRequest({
				url,
				ogTitle: preview?.ogTitle,
				ogDescription: preview?.ogDescription,
				ogImage: preview?.ogImage,
				note: note.trim() || undefined,
			});
			notify.success("Request submitted!", "We'll review it soon.");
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
		<Dialog onOpenChange={setOpen} open={open}>
			<DialogTrigger
				className={
					triggerRender
						? undefined
						: (triggerClassName ?? DEFAULT_TRIGGER_CLASS)
				}
				render={triggerRender}
			>
				{triggerLabel}
			</DialogTrigger>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Request a tool</DialogTitle>
					<DialogDescription>
						Paste a link to a tool you'd like to see added to the directory.
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-3">
					<div className="flex flex-col gap-1.5">
						<label
							className="font-medium text-foreground/70 text-sm"
							htmlFor="request-url"
						>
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
								// biome-ignore lint/performance/noImgElement lint/correctness/useImageSize: dynamic external og:image URL; dimensions set via className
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

					<div className="flex flex-col gap-1.5">
						<label
							className="font-medium text-foreground/70 text-sm"
							htmlFor="request-note"
						>
							Note{" "}
							<span className="font-normal text-foreground/30">(optional)</span>
						</label>
						<Input
							id="request-note"
							maxLength={300}
							onChange={(e) => setNote(e.target.value)}
							placeholder="Why should this be added?"
							value={note}
						/>
					</div>
				</div>

				{footerNotice}

				<DialogFooter showCloseButton>
					<Button
						disabled={!(isValidUrl(url) && online) || submitting}
						onClick={handleSubmit}
					>
						{submitting ? "Submitting…" : "Submit request"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
