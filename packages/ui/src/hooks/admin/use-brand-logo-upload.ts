"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import { uploadBrandLogo } from "@updatenight/ui/lib/admin/brands";
import { type ChangeEvent, useRef, useState } from "react";

/**
 * One hidden file input for all brand rows: `pick(slug)` opens the file
 * dialog for that brand, the chosen file is uploaded, then `onDone` runs.
 * Spread `inputProps` on an `<input type="file" className="hidden">`.
 */
export function useBrandLogoUpload(onDone: () => void) {
	const { notify } = useAdminKit();
	const inputRef = useRef<HTMLInputElement>(null);
	const targetSlug = useRef<string | null>(null);
	const [uploadingSlug, setUploadingSlug] = useState<string | null>(null);

	async function onChange(event: ChangeEvent<HTMLInputElement>) {
		const slug = targetSlug.current;
		const file = event.target.files?.[0];
		if (!(slug && file)) {
			return;
		}
		setUploadingSlug(slug);
		try {
			const error = await uploadBrandLogo(slug, file);
			if (error) {
				notify.error(error);
			}
		} finally {
			setUploadingSlug(null);
			event.target.value = "";
			onDone();
		}
	}

	function pick(slug: string) {
		targetSlug.current = slug;
		inputRef.current?.click();
	}

	return {
		inputProps: {
			accept: "image/jpeg,image/png,image/webp",
			onChange,
			ref: inputRef,
		},
		pick,
		uploadingSlug,
	};
}
