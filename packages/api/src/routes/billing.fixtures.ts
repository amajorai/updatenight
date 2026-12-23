// Test data of billing.test.ts.

export const accountUsage = {
	chatCostWeight: 2,
	chatWindowHours: 24,
	chatWindowLimit: 5,
	chatWindowResetAt: null,
	chatWindowUsed: 2,
	searchCostWeight: 1,
	searchWindowHours: 24,
	searchWindowLimit: 3,
	searchWindowResetAt: null,
	searchWindowUsed: 1,
};

export const seasonalOffer = {
	code: "BF30",
	name: "Black Friday",
	percentOff: 30,
	startsAt: "2026-11-26T10:00:00.000Z",
	endsAt: "2026-11-30T12:00:00.000Z",
	lastDay: "2026-11-29",
	lifetime: true,
	firstMonth: true,
};
