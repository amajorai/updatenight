"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiDelete, apiUpload } from "@/src/lib/api";
import {
	type KeptPhoto,
	LOST_PHOTO,
	movePhoto,
	type PendingPhoto,
	PHOTO_UPLOAD_PATH,
	type PhotoStatus,
	pickPhotos,
	type UploadedPhoto,
	uploadProblem,
} from "./photo-rules";

/**
 * Removes an upload that will not be posted. Best effort: an upload that was
 * never attached to a post shows nowhere, so a failed removal costs the
 * person nothing and is not worth an error in their way.
 */
export async function discardUpload(id: string) {
	try {
		await apiDelete<undefined>(
			`${PHOTO_UPLOAD_PATH}/${encodeURIComponent(id)}`
		);
	} catch {
		// Nothing to tell: see above.
	}
}

function withStatus(photo: PendingPhoto, next: PhotoStatus): PendingPhoto {
	const { alt, key, name, preview } = photo;
	return { alt, key, name, preview, ...next };
}

/**
 * The photos of the post being written. Each picked file uploads at once.
 * A photo removed, or a draft cancelled, while its upload is still running is
 * deleted on the server as soon as the upload answers, so nothing is left
 * behind. A finished upload outlives the page, because the draft keeps it.
 */
export function usePostPhotos() {
	const [photos, setPhotos] = useState<PendingPhoto[]>([]);
	const [problem, setProblem] = useState<string | null>(null);
	// The keys of the photos still wanted. A ref, so a second pick before the
	// next render still counts the first one, and an upload that answers late
	// can tell it was removed meanwhile.
	const wanted = useRef(new Set<string>());
	const latest = useRef(photos);
	latest.current = photos;
	const nextKey = useRef(0);

	const update = useCallback((key: string, next: PhotoStatus) => {
		setPhotos((list) =>
			list.map((photo) => (photo.key === key ? withStatus(photo, next) : photo))
		);
	}, []);

	const upload = useCallback(
		async (key: string, file: File) => {
			try {
				const stored = await apiUpload<UploadedPhoto>(
					PHOTO_UPLOAD_PATH,
					"file",
					file,
					(progress) => {
						if (wanted.current.has(key)) {
							update(key, { progress, status: "uploading" });
						}
					}
				);
				if (wanted.current.has(key)) {
					update(key, { id: stored.id, status: "ready", url: stored.url });
				} else {
					await discardUpload(stored.id);
				}
			} catch (error) {
				if (wanted.current.has(key)) {
					update(key, { error: uploadProblem(error), status: "failed" });
				}
			}
		},
		[update]
	);

	const add = useCallback(
		(files: readonly File[]) => {
			if (files.length === 0) {
				return;
			}
			const { accepted, problem: refused } = pickPhotos(
				files,
				wanted.current.size
			);
			setProblem(refused);
			const added = accepted.map((file) => {
				nextKey.current += 1;
				const photo: PendingPhoto = {
					alt: "",
					key: `photo-${nextKey.current}`,
					name: file.name,
					preview: URL.createObjectURL(file),
					progress: 0,
					status: "uploading",
				};
				wanted.current.add(photo.key);
				return { file, photo };
			});
			if (added.length === 0) {
				return;
			}
			setPhotos((list) => [...list, ...added.map(({ photo }) => photo)]);
			for (const { file, photo } of added) {
				upload(photo.key, file);
			}
		},
		[upload]
	);

	const forget = useCallback(
		(list: readonly PendingPhoto[], remove: boolean) => {
			for (const photo of list) {
				wanted.current.delete(photo.key);
				URL.revokeObjectURL(photo.preview);
				// A draft of the account still needs the photos it was saved with.
				if (remove && photo.status === "ready" && !photo.saved) {
					discardUpload(photo.id);
				}
			}
		},
		[]
	);

	const remove = useCallback(
		(key: string) => {
			forget(
				latest.current.filter((photo) => photo.key === key),
				true
			);
			setPhotos((list) => list.filter((photo) => photo.key !== key));
			setProblem(null);
		},
		[forget]
	);

	const setAlt = useCallback((key: string, alt: string) => {
		setPhotos((list) =>
			list.map((photo) => (photo.key === key ? { ...photo, alt } : photo))
		);
	}, []);

	const move = useCallback((key: string, step: -1 | 1) => {
		setPhotos((list) => movePhoto(list, key, step));
	}, []);

	/** Clears the strip. `discard` deletes the uploads; after a post they stay. */
	const reset = useCallback(
		(discard: boolean) => {
			forget(latest.current, discard);
			setPhotos([]);
			setProblem(null);
		},
		[forget]
	);

	/** Takes the photos of a sent post out of the strip; the uploads stay. */
	const dropSent = useCallback(
		(keys: ReadonlySet<string>) => {
			forget(
				latest.current.filter((photo) => keys.has(photo.key)),
				false
			);
			setPhotos((list) => list.filter((photo) => !keys.has(photo.key)));
			setProblem(null);
		},
		[forget]
	);

	/**
	 * Puts the photos of a draft in the strip, in place of what is there.
	 * `lost` says the draft had a photo that did not finish uploading.
	 */
	const restore = useCallback(
		(list: readonly KeptPhoto[], lost: boolean) => {
			forget(latest.current, false);
			wanted.current.clear();
			setPhotos(
				list.map((photo): PendingPhoto => {
					nextKey.current += 1;
					const key = `photo-${nextKey.current}`;
					wanted.current.add(key);
					return { ...photo, key, preview: photo.url, status: "ready" };
				})
			);
			setProblem(lost ? LOST_PHOTO : null);
		},
		[forget]
	);

	/** Marks the photos a saved draft now holds. */
	const markSaved = useCallback((ids: ReadonlySet<string>) => {
		setPhotos((list) =>
			list.map((photo) =>
				photo.status === "ready" && ids.has(photo.id)
					? { ...photo, saved: true }
					: photo
			)
		);
	}, []);

	// Leaving the page keeps the finished uploads, which the draft holds. One
	// still running is deleted once it answers.
	useEffect(() => () => forget(latest.current, false), [forget]);

	return {
		add,
		busy: photos.some((photo) => photo.status === "uploading"),
		dropSent,
		failed: photos.some((photo) => photo.status === "failed"),
		markSaved,
		move,
		photos,
		problem,
		remove,
		reset,
		restore,
		setAlt,
	};
}
