"use client";

import { useQuery } from "@tanstack/react-query";
import {
	type ClipboardEvent,
	createContext,
	type DragEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { apiDelete, apiGet, apiUpload } from "@/src/lib/api";
import { carriesFiles, filesOf } from "../community/post-photos/photo-rules";
import {
	CHAT_PICTURES_PATH,
	MAX_PICTURE_BYTES,
	type PendingPicture,
	parsePictureData,
	pickPictures,
	pictureParts,
	pictureProblem,
	smallerSize,
} from "./chat-picture-rules";

/** JPEG and WebP quality of a picture that was made smaller. */
const QUALITY = 0.86;

/**
 * The file made to fit, so a photo from a phone goes up fast. A GIF stays as
 * it is, because drawing it would stop it moving, and so does a file the
 * browser cannot read: the server says what is wrong with it.
 */
async function fitted(file: File): Promise<Blob> {
	if (file.type === "image/gif") {
		return file;
	}
	try {
		const bitmap = await createImageBitmap(file);
		const size = smallerSize(bitmap.width, bitmap.height);
		if (!size) {
			bitmap.close();
			return file;
		}
		const canvas = document.createElement("canvas");
		canvas.width = size.width;
		canvas.height = size.height;
		canvas.getContext("2d")?.drawImage(bitmap, 0, 0, size.width, size.height);
		bitmap.close();
		const drawn = await new Promise<Blob | null>((resolve) => {
			canvas.toBlob(resolve, file.type, QUALITY);
		});
		return drawn ?? file;
	} catch {
		return file;
	}
}

/** Best effort: the server clears a picture that was never sent by itself. */
async function discard(id: string) {
	try {
		await apiDelete(`${CHAT_PICTURES_PATH}/${id}`);
	} catch {
		// Nothing to tell: see above.
	}
}

export interface ChatPicturesState {
	add: (files: readonly File[]) => void;
	/** Something is still uploading, so the message waits for it. */
	busy: boolean;
	/** Files are being dragged over the chat. */
	dropping: boolean;
	enabled: boolean;
	pictures: readonly PendingPicture[];
	problem: string | null;
	/** At least one picture can go along with the next message. */
	ready: boolean;
	remove: (key: string) => void;
}

export const ChatPicturesContext = createContext<ChatPicturesState | null>(
	null
);

/**
 * The pictures of the next message. Each picked file uploads at once, for the
 * chat that is open; another chat starts without them. The server says
 * whether pictures can be added at all, and nothing shows until it does.
 */
export function useChatPictures(chatId: string, open: boolean) {
	const { data: enabled = false } = useQuery({
		enabled: open,
		queryFn: async () =>
			(await apiGet<{ enabled?: unknown }>(CHAT_PICTURES_PATH)).enabled ===
			true,
		queryKey: ["agent", "pictures-enabled"],
		retry: false,
		staleTime: 5 * 60_000,
	});
	const [pictures, setPictures] = useState<PendingPicture[]>([]);
	const [problem, setProblem] = useState<string | null>(null);
	const [dropping, setDropping] = useState(false);
	// The pictures still wanted. A ref, so an upload that answers late can
	// tell that it was removed meanwhile.
	const wanted = useRef(new Set<string>());
	const latest = useRef(pictures);
	latest.current = pictures;
	const nextKey = useRef(0);

	const update = useCallback((next: PendingPicture) => {
		setPictures((list) =>
			list.map((picture) => (picture.key === next.key ? next : picture))
		);
	}, []);

	const upload = useCallback(
		async ({ key, name, preview }: PendingPicture, file: File) => {
			const fail = (error: string) =>
				update({ error, key, name, preview, status: "failed" });
			try {
				const blob = await fitted(file);
				if (!wanted.current.has(key)) {
					return;
				}
				if (blob.size > MAX_PICTURE_BYTES) {
					fail(`${name} is over ${MAX_PICTURE_BYTES / (1024 * 1024)} MB.`);
					return;
				}
				const data = parsePictureData(
					await apiUpload<unknown>(
						`${CHAT_PICTURES_PATH}?chat=${encodeURIComponent(chatId)}`,
						"file",
						blob,
						(progress) =>
							update({ key, name, preview, progress, status: "uploading" })
					)
				);
				if (data && !wanted.current.has(key)) {
					await discard(data.id);
				} else if (data) {
					update({ data, key, name, preview, status: "ready" });
				} else {
					fail(pictureProblem(null, name));
				}
			} catch (error) {
				fail(pictureProblem(error, name));
			}
		},
		[chatId, update]
	);

	const add = useCallback(
		(files: readonly File[]) => {
			if (files.length === 0) {
				return;
			}
			const picked = pickPictures(files, wanted.current.size);
			setProblem(picked.problem);
			const added = picked.accepted.map((file) => {
				nextKey.current += 1;
				const picture: PendingPicture = {
					key: `picture-${nextKey.current}`,
					name: file.name || "The picture",
					preview: URL.createObjectURL(file),
					progress: 0,
					status: "uploading",
				};
				wanted.current.add(picture.key);
				return { file, picture };
			});
			setPictures((list) => [...list, ...added.map(({ picture }) => picture)]);
			for (const { file, picture } of added) {
				upload(picture, file);
			}
		},
		[upload]
	);

	const forget = useCallback(
		(gone: readonly PendingPicture[], unsent: boolean) => {
			for (const picture of gone) {
				wanted.current.delete(picture.key);
				URL.revokeObjectURL(picture.preview);
				if (unsent && picture.status === "ready") {
					discard(picture.data.id);
				}
			}
			const keys = new Set(gone.map((picture) => picture.key));
			const stay = (picture: PendingPicture) => !keys.has(picture.key);
			latest.current = latest.current.filter(stay);
			setPictures((list) => list.filter(stay));
			setProblem(null);
		},
		[]
	);

	const remove = useCallback(
		(key: string) =>
			forget(
				latest.current.filter((picture) => picture.key === key),
				true
			),
		[forget]
	);

	/** The parts of the next message. A picture that failed stays on show. */
	const take = useCallback(() => {
		const sent = latest.current.filter(({ status }) => status === "ready");
		forget(sent, false);
		return pictureParts(sent);
	}, [forget]);

	// Pictures belong to the chat they were added to.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the chat changes
	useEffect(() => () => forget(latest.current, true), [chatId, forget]);

	const busy = pictures.some((picture) => picture.status === "uploading");
	const ready = pictures.some((picture) => picture.status === "ready");
	const state = useMemo<ChatPicturesState>(
		() => ({ add, busy, dropping, enabled, pictures, problem, ready, remove }),
		[add, busy, dropping, enabled, pictures, problem, ready, remove]
	);

	/** Paste and drop, for the element around the chat. */
	const targetProps = useMemo(
		() =>
			enabled
				? {
						onDragLeave: (event: DragEvent) => {
							if (
								!event.currentTarget.contains(
									event.relatedTarget as Node | null
								)
							) {
								setDropping(false);
							}
						},
						onDragOver: (event: DragEvent) => {
							if (carriesFiles(event.dataTransfer)) {
								event.preventDefault();
								event.dataTransfer.dropEffect = "copy";
								setDropping(true);
							}
						},
						onDrop: (event: DragEvent) => {
							setDropping(false);
							if (carriesFiles(event.dataTransfer)) {
								event.preventDefault();
								add(filesOf(event.dataTransfer));
							}
						},
						onPaste: (event: ClipboardEvent) => {
							const files = filesOf(event.clipboardData);
							// Text copied from an office app carries a picture of
							// itself; the text is what was meant.
							if (files.length > 0 && !event.clipboardData.getData("text")) {
								event.preventDefault();
								add(files);
							}
						},
					}
				: {},
		[add, enabled]
	);

	return { state, take, targetProps };
}
