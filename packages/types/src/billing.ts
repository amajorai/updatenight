import type { Tier } from "./user.ts";

export type SubscriptionStatus = "active" | "canceled" | "expired" | "past_due";

export interface Subscription {
	_id: string;
	createdAt: Date;
	currentPeriodEnd?: Date;
	expiresAt?: Date;
	polarId?: string;
	status: SubscriptionStatus;
	tier: Tier;
	updatedAt: Date;
	userId: string;
}

export interface SearchQuota {
	_id: string;
	count: number;
	dateUtc: string;
	userOrSession: string;
}
