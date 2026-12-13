"use client";

import { cn } from "@updatenight/ui/lib/utils";
import {
	FileCodeIcon as FileCode,
	FileCodeIcon as FileJson,
	FileTextIcon as FileText,
	ImageIcon,
	XIcon as X,
} from "lucide-react";
import { useState } from "react";
import { AgentImage } from "../agent-image";
import { ImageLightbox } from "../image-lightbox";

export interface FileAttachmentProps {
	className?: string;
	display?: "chip" | "image-only";
	enableImagePreview?: boolean;
	filename: string;
	id: string;
	isImage?: boolean;
	onRemove?: () => void;
	size?: number;
	url?: string;
}

function formatFileSize(bytes: number): string {
	if (bytes < 1024) {
		return `${bytes} B`;
	}
	if (bytes < 1024 * 1024) {
		return `${(bytes / 1024).toFixed(1)} KB`;
	}
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type FileIconName = "image" | "code" | "data" | "text";

function getFileIconName(filename: string, isImage?: boolean): FileIconName {
	if (isImage) {
		return "image";
	}

	const ext = filename.split(".").pop()?.toLowerCase();

	if (
		[
			"js",
			"ts",
			"jsx",
			"tsx",
			"py",
			"rb",
			"go",
			"rs",
			"java",
			"kt",
			"swift",
			"c",
			"cpp",
			"h",
			"hpp",
			"cs",
			"php",
		].includes(ext || "")
	) {
		return "code";
	}

	if (["json", "yaml", "yml", "xml"].includes(ext || "")) {
		return "data";
	}

	return "text";
}

function ImageThumbnail({
	filename,
	url,
	canPreview,
	isImageOnly,
	openLightbox,
}: {
	filename: string;
	url: string;
	canPreview: boolean;
	isImageOnly: boolean;
	openLightbox: (e: React.MouseEvent) => void;
}) {
	const cls = isImageOnly
		? cn(
				"size-8 shrink-0 overflow-hidden rounded-[calc(var(--an-input-border-radius)-var(--an-context-padding)-2px)]",
				canPreview ? "cursor-pointer" : "cursor-default"
			)
		: cn(
				"w-8 shrink-0 self-stretch overflow-hidden rounded-[calc(var(--an-input-border-radius)-var(--an-context-padding)-2px)]",
				canPreview ? "cursor-pointer" : "cursor-default"
			);
	return (
		<button
			className={cls}
			onClick={canPreview ? openLightbox : undefined}
			type="button"
		>
			<AgentImage
				alt={filename}
				className={
					isImageOnly
						? "h-full w-full object-cover"
						: "aspect-square h-full w-full object-cover"
				}
				height={32}
				src={url}
				width={32}
			/>
		</button>
	);
}

function renderFileIcon(iconName: FileIconName) {
	switch (iconName) {
		case "image":
			return <ImageIcon className="size-4 text-muted-foreground" />;
		case "code":
			return <FileCode className="size-4 text-muted-foreground" />;
		case "data":
			return <FileJson className="size-4 text-muted-foreground" />;
		default:
			return <FileText className="size-4 text-muted-foreground" />;
	}
}

export function FileAttachment({
	id,
	filename,
	size,
	isImage,
	url,
	onRemove,
	className,
	display = "chip",
	enableImagePreview = true,
}: FileAttachmentProps) {
	const [isLightboxOpen, setIsLightboxOpen] = useState(false);
	const iconName = getFileIconName(filename, isImage);
	const isImageOnly = display === "image-only" && isImage && !!url;
	const canPreview = Boolean(enableImagePreview && isImage && url);

	const openLightbox = (event: React.MouseEvent) => {
		event.stopPropagation();
		setIsLightboxOpen(true);
	};

	return (
		<div
			className={cn(
				"group/attachment relative rounded-[calc(var(--an-input-border-radius)-var(--an-context-padding))] bg-muted/50",
				isImageOnly
					? "flex size-10 items-center justify-center"
					: "flex min-w-[120px] max-w-[200px] items-center gap-2 py-1 pr-2 pl-1",
				className
			)}
		>
			{isImageOnly && url ? (
				<ImageThumbnail
					canPreview={canPreview}
					filename={filename}
					isImageOnly={true}
					openLightbox={openLightbox}
					url={url}
				/>
			) : (
				<>
					{isImage && url ? (
						<ImageThumbnail
							canPreview={canPreview}
							filename={filename}
							isImageOnly={false}
							openLightbox={openLightbox}
							url={url}
						/>
					) : (
						<div className="flex w-8 shrink-0 items-center justify-center self-stretch rounded-[calc(var(--an-input-border-radius)-var(--an-context-padding)-2px)] bg-muted">
							{renderFileIcon(iconName)}
						</div>
					)}

					<div className="flex min-w-0 flex-col">
						<span
							className="truncate font-medium text-foreground text-sm"
							title={filename}
						>
							{filename}
						</span>
						{size !== undefined && (
							<span className="text-[10px] text-muted-foreground">
								{formatFileSize(size)}
							</span>
						)}
					</div>
				</>
			)}

			{onRemove && (
				<button
					className="absolute -top-1.5 -right-1.5 z-10 flex size-4 items-center justify-center rounded-full border border-border bg-background text-muted-foreground opacity-0 transition-[opacity,transform] duration-150 ease-out hover:text-foreground active:scale-[0.97] focus-visible:opacity-100 group-hover/attachment:opacity-100 pointer-coarse:opacity-100"
					onClick={(e) => {
						e.stopPropagation();
						onRemove();
					}}
					type="button"
				>
					<X className="size-3" />
				</button>
			)}

			{canPreview && url && (
				<ImageLightbox
					images={[{ id, url, filename }]}
					onClose={() => setIsLightboxOpen(false)}
					open={isLightboxOpen}
				/>
			)}
		</div>
	);
}
