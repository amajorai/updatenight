const state = globalThis.__UPDATENIGHT_E2E_STATE__;

export async function createCheckout(userId, tier, period) {
	state.checkoutRequests.push({ userId, tier, period });
	const apiUrl = process.env.VITE_SERVER_URL ?? "http://127.0.0.1:3000";
	return { url: `${apiUrl}/checkout?tier=${encodeURIComponent(tier)}&period=${period}` };
}
