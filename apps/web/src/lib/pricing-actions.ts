import type { Tier } from "@updatenight/types";
import { apiPost } from "./api";

export async function createTierCheckout(
	tier: Tier,
	period: "monthly" | "yearly"
): Promise<{ url: string }> {
	return await apiPost<{ url: string }>("/api/billing/checkout", {
		period,
		tier,
	});
}

export async function createProjectPackCheckout(): Promise<{ url: string }> {
	return await apiPost<{ url: string }>("/api/billing/project-pack/checkout");
}
