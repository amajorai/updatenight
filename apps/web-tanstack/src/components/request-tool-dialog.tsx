import {
	fetchOgPreview,
	submitToolRequest,
} from "@/lib/request-tool-actions";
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
import { sileo } from "sileo";

interface OgPreview {
	ogTitle: string | null;
	ogDescription: string | null;
	ogImage: string | null;
}

function isValidUrl(value: string): boolean {
	try {
		const parsed = new URL(value);
		return parsed.protocol === "http:" || parsed.protocol === "https:";
	} catch {
		return false;
	}
}

export function RequestToolDialog() {
	const [open, setOpen] = useState(false);
	const [url, setUrl] = useState("");
	const [note, setNote] = useState("");
	const [preview, setPreview] = useState<OgPreview | null>(null);
	const [previewing, setPreviewing] = useState(false);
	const [submitting, setSubmitting] = useState(false);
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
		if (debounceRef.current) clearTimeout(debounceRef.current);

		if (!isValidUrl(url)) {
			setPreview(null);
			return;
		}

		setPreviewing(true);
		debounceRef.current = setTimeout(async () => {
			try {
				const result = await fetchOgPreview({ data: { url } });
				setPreview(result);
			} catch {
				setPreview({ ogTitle: null, ogDescription: null, ogImage: null });
			} finally {
				setPreviewing(false);
			}
		}, 600);

		return () => {
			if (debounceRef.current) clearTimeout(debounceRef.current);
		};
	}, [url]);

	async function handleSubmit() {
		if (!isValidUrl(url)) {
			sileo.error({ title: "Please enter a valid URL." });
			return;
		}
		setSubmitting(true);
		try {
			await submitToolRequest({
				data: {
					url,
					ogTitle: preview?.ogTitle,
					ogDescription: preview?.ogDescription,
					ogImage: preview?.ogImage,
					note: note.trim() || undefined,
				},
			});
			sileo.success({ title: "Request submitted!", description: "We'll review it soon." });
			setOpen(false);
		} catch {
			sileo.error({ title: "Failed to submit. Please try again." });
		} finally {
			setSubmitting(false);
		}
	}

	const hasPreview =
		preview && (preview.ogTitle || preview.ogDescription || preview.ogImage);

	return (
		<Dialog onOpenChange={setOpen} open={open}>
			<DialogTrigger
				render={
					<Button
						className="rounded-full px-3 py-1 text-foreground/30 hover:text-foreground/70 hover:bg-foreground/5 h-auto font-medium text-sm"
						variant="ghost"
					/>
				}
			>
				Request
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
							className="text-sm font-medium text-foreground/70"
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
						<div className="h-20 rounded-2xl bg-foreground/[0.03] animate-pulse" />
					)}

					{!previewing && hasPreview && (
						<div className="flex gap-3 rounded-2xl bg-foreground/[0.03] p-3 ring-1 ring-foreground/5">
							{preview.ogImage && (
								<img
									alt={preview.ogTitle ?? "Preview"}
									className="h-16 w-28 flex-shrink-0 rounded-xl object-cover"
									src={preview.ogImage}
								/>
							)}
							<div className="flex min-w-0 flex-col gap-1">
								{preview.ogTitle && (
									<p className="truncate text-sm font-medium leading-tight">
										{preview.ogTitle}
									</p>
								)}
								{preview.ogDescription && (
									<p className="line-clamp-2 text-xs text-foreground/50 leading-snug">
										{preview.ogDescription}
									</p>
								)}
							</div>
						</div>
					)}

					<div className="flex flex-col gap-1.5">
						<label
							className="text-sm font-medium text-foreground/70"
							htmlFor="request-note"
						>
							Note{" "}
							<span className="text-foreground/30 font-normal">(optional)</span>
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

				<DialogFooter showCloseButton>
					<Button
						disabled={!isValidUrl(url) || submitting}
						onClick={handleSubmit}
					>
						{submitting ? "Submitting…" : "Submit request"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
