import { Polar } from "@polar-sh/sdk";
import { env } from "@updatenight/env/server";
import type { Tier } from "@updatenight/types";

function getClient(): Polar {
	const sandbox = env.POLAR_SANDBOX === "true";
	return new Polar({
		accessToken: env.POLAR_ACCESS_TOKEN,
		server: sandbox ? "sandbox" : "production",
	});
}

const PRODUCT_IDS: Partial<Record<Tier, string>> = {
	pro: process.env.POLAR_PRODUCT_PRO ?? "",
	studio: process.env.POLAR_PRODUCT_STUDIO ?? "",
	lifetime: process.env.POLAR_PRODUCT_LIFETIME ?? "",
};

const PRODUCT_IDS_MONTHLY: Partial<Record<Tier, string>> = {
	pro: process.env.POLAR_PRODUCT_PRO_MONTHLY ?? "",
	studio: process.env.POLAR_PRODUCT_STUDIO_MONTHLY ?? "",
};

export async function createCheckout(
	userId: string,
	tier: Tier,
	period: "monthly" | "yearly" = "yearly"
): Promise<{ url: string }> {
	const polar = getClient();
	const productId =
		period === "monthly" ? PRODUCT_IDS_MONTHLY[tier] : PRODUCT_IDS[tier];
	if (!productId) {
		throw new Error(`No product ID for tier: ${tier} (${period})`);
	}

	const checkout = await polar.checkouts.create({
		products: [productId],
		successUrl: env.POLAR_SUCCESS_URL,
		externalCustomerId: userId,
	});

	return { url: checkout.url };
}

export async function getSubscription(userId: string) {
	const { Subscription } = await import("@updatenight/db");
	return Subscription.findOne({ userId }).lean();
}

export async function cancelSubscription(userId: string): Promise<void> {
	const polar = getClient();
	const { Subscription } = await import("@updatenight/db");
	const sub = await Subscription.findOne({ userId, status: "active" });
	if (!sub?.polarId) {
		return;
	}

	await polar.subscriptions.revoke({ id: sub.polarId });
	sub.status = "canceled";
	await sub.save();
}

export async function handleWebhook(req: Request): Promise<void> {
	const { Subscription } = await import("@updatenight/db");
	const body = (await req.json()) as {
		type: string;
		data: {
			customer_external_id?: string;
			status?: string;
			product?: { metadata?: { tier?: string } };
			current_period_end?: string;
			id?: string;
		};
	};

	const { type, data } = body;

	if (type === "subscription.created" || type === "subscription.updated") {
		const userId = data.customer_external_id;
		if (!userId) {
			return;
		}
		const tier = (data.product?.metadata?.tier ?? "pro") as Tier;
		await Subscription.findOneAndUpdate(
			{ userId },
			{
				userId,
				tier,
				status: data.status ?? "active",
				polarId: data.id,
				currentPeriodEnd: data.current_period_end
					? new Date(data.current_period_end)
					: undefined,
			},
			{ upsert: true }
		);
	}

	if (type === "subscription.canceled") {
		const userId = data.customer_external_id;
		if (!userId) {
			return;
		}
		await Subscription.findOneAndUpdate({ userId }, { status: "canceled" });
	}
}
