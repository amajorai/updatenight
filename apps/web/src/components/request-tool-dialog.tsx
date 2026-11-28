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
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConnectionNotice } from "@/src/components/offline/offline-indicator";
import { connectionMessage } from "@/src/lib/offline/online";
import { requireConnection, useOnline } from "@/src/lib/offline/use-online";

import {
	fetchOgPreview,
	submitToolRequest,
} from "@/src/lib/request-tool-actions";

interface OgPreview {
	ogDescription: string | null;
	ogImage: string | null;
	ogTitle: string | null;
}

function isValidUrl(value: string): boolean {
	try {
		const parsed = new URL(value);
		return parsed.protocol === "http:" || parsed.protocol === "https:";
	} catch {
		return false;
	}
}

export function RequestToolDialog({
	triggerClassName,
	triggerLabel = "Submit a tool",
}: {
	triggerClassName?: string;
	triggerLabel?: string;
} = {}) {
	const [open, setOpen] = useState(false);
	const [url, setUrl] = useState("");
	const [note, setNote] = useState("");
	const [preview, setPreview] = useState<OgPreview | null>(null);
	const [previewing, setPreviewing] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const online = useOnline();
	const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
				const result = await fetchOgPreview(url);
				setPreview(result);
			} catch {
				setPreview({ ogTitle: null, ogDescription: null, ogImage: null });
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
			toast.error("Please enter a valid URL.");
			return;
		}
		if (!requireConnection()) {
			return;
		}
		setSubmitting(true);
		try {
			await submitToolRequest({
				url,
				ogTitle: preview?.ogTitle,
				ogDescription: preview?.ogDescription,
				ogImage: preview?.ogImage,
				note: note.trim() || undefined,
			});
			toast.success("Request submitted!", {
				description: "We'll review it soon.",
			});
			setOpen(false);
		} catch {
			toast.error(connectionMessage("Failed to submit. Please try again."));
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
					triggerClassName ??
					"cursor-pointer rounded-sm text-left outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				}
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

				<ConnectionNotice what="Requesting a tool" />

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
