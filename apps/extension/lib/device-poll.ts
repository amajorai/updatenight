export type DevicePollResult =
	| { status: "authorized"; token: string }
	| { status: "pending" }
	| { status: "slow_down" }
	| { status: "expired" }
	| { status: "denied" };

export type DevicePollFailure = "denied" | "expired" | "failed";

interface DevicePollOptions {
	expiresInSeconds: number;
	intervalSeconds: number;
	signal: AbortSignal;
	wait: (milliseconds: number, signal: AbortSignal) => Promise<void>;
	poll: (signal: AbortSignal) => Promise<DevicePollResult>;
	onAuthorized: (token: string) => Promise<void>;
	onFailure: (reason: DevicePollFailure) => Promise<void> | void;
	now?: () => number;
}

export async function runDeviceAuthorizationPoll({
	expiresInSeconds,
	intervalSeconds,
	signal,
	wait,
	poll,
	onAuthorized,
	onFailure,
	now = Date.now,
}: DevicePollOptions): Promise<void> {
	const deadline = now() + Math.max(0, expiresInSeconds) * 1000;
	let interval = Math.max(1, intervalSeconds);

	while (!signal.aborted) {
		const remaining = deadline - now();
		if (remaining <= 0) {
			break;
		}

		try {
			await wait(Math.min(interval * 1000, remaining), signal);
		} catch {
			if (signal.aborted) {
				return;
			}
			await onFailure("failed");
			return;
		}
		if (signal.aborted) {
			return;
		}
		if (now() >= deadline) {
			break;
		}

		let result: DevicePollResult;
		try {
			result = await poll(signal);
		} catch {
			continue;
		}

		switch (result.status) {
			case "authorized":
				try {
					await onAuthorized(result.token);
				} catch {
					await onFailure("failed");
				}
				return;
			case "pending":
				continue;
			case "slow_down":
				interval = Math.min(interval + 5, 30);
				continue;
			case "expired":
				await onFailure("expired");
				return;
			case "denied":
				await onFailure("denied");
				return;
		}
	}

	if (!signal.aborted) {
		await onFailure("expired");
	}
}
