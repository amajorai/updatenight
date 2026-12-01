"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import { settle } from "@updatenight/ui/lib/admin/action-result";
import { useState } from "react";

/**
 * Saving state and the error line of an admin create or edit form. `submit`
 * runs the write (see settle); on failure the form shows the error (or
 * `failure`), on success the dialog closes, `success` is toasted and
 * `onSaved` runs.
 */
export function useAdminFormSubmit(onSaved: () => void) {
	const { notify } = useAdminKit();
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit(
		request: () => Promise<unknown>,
		{
			close,
			failure = "Failed",
			success,
		}: { close: () => void; failure?: string; success?: string }
	) {
		setSaving(true);
		setError(null);
		try {
			const result = await settle(request, failure);
			if (!result.ok) {
				setError(result.error ?? failure);
				return;
			}
			close();
			if (success) {
				notify.success(success);
			}
			onSaved();
		} finally {
			setSaving(false);
		}
	}

	return { error, saving, setError, submit };
}
