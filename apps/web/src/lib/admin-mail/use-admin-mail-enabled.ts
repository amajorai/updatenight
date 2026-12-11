"use client";

import { useEffect, useState } from "react";
import { adminMailEnabledAction } from "@/app/admin/mail/actions";

// Whether the admin Mail addresses page exists on this server: the API has
// the Cloudflare settings and the viewer is an admin. Until the answer is in,
// and whenever it is no, the link is not shown. The sidebar and the phone
// menu share one question.
let pending: Promise<boolean> | null = null;

function askOnce(): Promise<boolean> {
	if (!pending) {
		// Only a yes is kept: after a no (signed out, not an admin, settings
		// missing) the next sidebar that mounts asks again.
		pending = adminMailEnabledAction()
			.catch(() => false)
			.then((value) => {
				if (!value) {
					pending = null;
				}
				return value;
			});
	}
	return pending;
}

export function useAdminMailEnabled(active: boolean): boolean {
	const [enabled, setEnabled] = useState(false);
	useEffect(() => {
		if (!active) {
			return;
		}
		let live = true;
		askOnce().then((value) => {
			if (live) {
				setEnabled(value);
			}
		});
		return () => {
			live = false;
		};
	}, [active]);
	return enabled;
}
