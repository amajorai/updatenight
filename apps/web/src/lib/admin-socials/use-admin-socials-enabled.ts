"use client";

import { useEffect, useState } from "react";
import { adminSocialsEnabledAction } from "@/app/admin/socials/actions";

// Whether the admin Socials page exists on this site: the web switch is on,
// the API serves it and the viewer is an admin. Until the answer is in, and
// whenever it is no, the link is not shown. The sidebar and the phone menu
// share one question.
let pending: Promise<boolean> | null = null;

function askOnce(): Promise<boolean> {
	if (!pending) {
		// Only a yes is kept: after a no the next sidebar that mounts asks again.
		pending = adminSocialsEnabledAction()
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

export function useAdminSocialsEnabled(active: boolean): boolean {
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
