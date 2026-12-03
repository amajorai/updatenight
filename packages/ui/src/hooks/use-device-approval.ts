"use client";

import {
	type DeviceApprovalClient,
	type DeviceRequest,
	loadDeviceRequest,
	runDeviceAction,
} from "@updatenight/ui/lib/device-approval";
import { useEffect, useState } from "react";

/**
 * State of a device approval page. While signed in it loads the code with
 * GET /device first: that names the app that asks, and from better-auth
 * 1.6.11 the server refuses approve and deny without it. A refused approve
 * or deny stays on the page with its message; onDone runs only when the call
 * worked.
 */
export function useDeviceApproval({
	client,
	onDone,
	signedIn,
	userCode,
}: {
	client: DeviceApprovalClient;
	onDone: (action: "approve" | "deny") => void;
	signedIn: boolean;
	userCode: string;
}) {
	const [request, setRequest] = useState<DeviceRequest>({ state: "loading" });
	const [actionError, setActionError] = useState<string | null>(null);
	const [processing, setProcessing] = useState(false);

	useEffect(() => {
		if (!signedIn) {
			return;
		}
		let current = true;
		setRequest({ state: "loading" });
		loadDeviceRequest(client, userCode).then((loaded) => {
			if (current) {
				setRequest(loaded);
			}
		});
		return () => {
			current = false;
		};
	}, [client, signedIn, userCode]);

	async function act(action: "approve" | "deny") {
		setProcessing(true);
		setActionError(null);
		const message = await runDeviceAction(client, action, userCode);
		setProcessing(false);
		if (message) {
			setActionError(message);
			return;
		}
		onDone(action);
	}

	return { act, actionError, processing, request };
}
