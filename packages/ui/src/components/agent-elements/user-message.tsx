import { cn } from "@updatenight/ui/lib/utils";
import type { UIMessage } from "ai";
import { memo, useState } from "react";
import { AgentImage } from "./agent-image";
import { ImageLightbox } from "./image-lightbox";
import { FileAttachment } from "./input/file-attachment";

export interface UserMessageProps {
	className?: string;
	enableImagePreview?: boolean;
	message: UIMessage;
}

type MessagePart = UIMessage["parts"][number];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function isTextPart(part: MessagePart): part is { type: "text"; text: string } {
	return (
		part.type === "text" &&
		typeof (part as { text?: unknown }).text === "string"
	);
}

function getImageUrlFromPart(part: unknown): string | null {
	if (!isRecord(part)) {
		return null;
	}
	const type = part.type;
	if (typeof type !== "string") {
		return null;
	}

	if (type === "image") {
		const imagePart = part as { url?: string; image?: string };
		return imagePart.url ?? imagePart.image ?? null;
	}

	if (type === "data-image") {
		const dataPart = part as { data?: { url?: string } };
		return dataPart.data?.url ?? null;
	}

	if (type === "file") {
		const filePart = part as { mimeType?: string; url?: string; data?: string };
		if (filePart.mimeType?.startsWith("image/")) {
			if (filePart.url) {
				return filePart.url;
			}
			if (filePart.data) {
				return `data:${filePart.mimeType};base64,${filePart.data}`;
			}
		}
	}

	return null;
}

interface FilePart {
	fileName?: string;
	filename?: string;
	mimeType?: string;
	name?: string;
	size?: number;
	type: "file";
	url?: string;
}

function getFileFromPart(part: unknown) {
	if (!isRecord(part)) {
		return null;
	}
	if (part.type !== "file") {
		return null;
	}
	const filePart = part as unknown as FilePart;
	const filename =
		filePart.filename || filePart.name || filePart.fileName || "Attachment";
	const isImage = filePart.mimeType?.startsWith("image/") ?? false;
	if (isImage) {
		return null;
	}
	return {
		filename,
		size: filePart.size,
	};
}

function extractMessageMedia(message: UIMessage) {
	const images: string[] = [];
	const files: Array<{ filename: string; size?: number }> = [];
	for (const part of message.parts ?? []) {
		const imageUrl = getImageUrlFromPart(part);
		if (imageUrl) {
			images.push(imageUrl);
		}
		const file = getFileFromPart(part);
		if (file) {
			files.push(file);
		}
	}
	if (isRecord(message) && Array.isArray(message.experimental_attachments)) {
		for (const att of message.experimental_attachments as Array<{
			contentType?: string;
			url?: string;
		}>) {
			if (att.contentType?.startsWith("image/") && att.url) {
				images.push(att.url);
			}
		}
	}
	return { images, files };
}

export const UserMessage = memo(function UserMessage({
	message,
	className,
	enableImagePreview = true,
}: UserMessageProps) {
	const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
	const textParts = message.parts?.filter(isTextPart) ?? [];
	const text = textParts.map((p) => p.text).join("");
	const { images, files } = extractMessageMedia(message);

	if (!text && images.length === 0 && files.length === 0) {
		return null;
	}

	const lightboxImages = images.map((url, i) => ({
		id: `${message.id}-img-${i}`,
		url,
		filename: `image-${i + 1}`,
	}));

	return (
		<div className={cn("flex flex-col items-end gap-1", className)}>
			{images.length > 0 &&
				lightboxImages.map((img, i) => (
					<button
						className={cn(
							"max-w-[200px] rounded-an-message bg-an-foreground/4 p-1.5",
							enableImagePreview ? "cursor-pointer" : "cursor-default"
						)}
						key={img.id}
						onClick={enableImagePreview ? () => setLightboxIndex(i) : undefined}
						type="button"
					>
						<AgentImage
							alt="attachment"
							className="block max-h-[120px] max-w-[184px] rounded-an-message-inner object-cover"
							height={120}
							src={img.url}
							width={184}
						/>
					</button>
				))}
			{enableImagePreview && lightboxImages.length > 0 && (
				<ImageLightbox
					images={lightboxImages}
					initialIndex={lightboxIndex ?? 0}
					onClose={() => setLightboxIndex(null)}
					open={lightboxIndex !== null}
				/>
			)}
			{files.length > 0 && (
				<div className="flex flex-col items-end gap-2">
					{files.map((file) => (
						<FileAttachment
							filename={file.filename}
							id={file.filename}
							key={file.filename}
							size={file.size}
						/>
					))}
				</div>
			)}
			{text && (
				<div className="ms-[70px] max-w-[calc(95%-40px)]">
					<div className="rounded-an-message bg-an-user-message-bg px-3.5 py-1.5 text-an-user-message-text text-sm transition-colors">
						<p className="wrap-break-word whitespace-pre-wrap leading-5">
							{text}
						</p>
					</div>
				</div>
			)}
		</div>
	);
});
