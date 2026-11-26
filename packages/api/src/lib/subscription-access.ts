export interface SubscriptionAccess {
	currentPeriodEnd?: Date | string | null;
	expiresAt?: Date | string | null;
	status?: string;
	tier?: string;
}

export function isSubscriptionCurrentlyActive(
	subscription: SubscriptionAccess | null | undefined,
	now = Date.now()
): boolean {
	if (subscription?.status !== "active") {
		return false;
	}

	for (const end of [subscription.expiresAt, subscription.currentPeriodEnd]) {
		if (end == null) {
			continue;
		}

		const endTime = end instanceof Date ? end.getTime() : Date.parse(end);
		if (!Number.isFinite(endTime) || endTime <= now) {
			return false;
		}
	}

	return true;
}
