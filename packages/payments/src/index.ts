import { Polar } from "@polar-sh/sdk";
import { validateEvent } from "@polar-sh/sdk/webhooks";
import type { SponsorshipSlot } from "@updatenight/config";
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

const SPONSORSHIP_PRODUCT_IDS: Record<SponsorshipSlot, string> = {
	starter: process.env.POLAR_PRODUCT_SPONSOR_STARTER ?? "",
	newsletter: process.env.POLAR_PRODUCT_SPONSOR_NEWSLETTER ?? "",
	platinum: process.env.POLAR_PRODUCT_SPONSOR_PLATINUM ?? "",
	spotlight: process.env.POLAR_PRODUCT_SPONSOR_SPOTLIGHT ?? "",
};

interface WebhookData {
	current_period_end?: string;
	customer?: { email?: string };
	customer_external_id?: string;
	id?: string;
	metadata?: { type?: string; slot?: string; onboardToken?: string };
	product?: {
		metadata?: {
			tier?: string;
			type?: string;
			slot?: string;
			onboardToken?: string;
		};
	};
	status?: string;
}

async function handleSponsorshipSubscription(
	data: WebhookData,
	onboardToken: string | undefined,
	slot: SponsorshipSlot | undefined,
	buyerEmail: string | undefined
): Promise<void> {
	const { Sponsorship, Entry } = await import("@updatenight/db");
	const filter = onboardToken
		? { onboardToken }
		: { polarSubscriptionId: data.id };
	const update: Record<string, unknown> = {
		status: "active",
		polarSubscriptionId: data.id,
		startsAt: new Date(),
	};
	if (buyerEmail) {
		update.buyerEmail = buyerEmail;
	}
	if (slot) {
		update.slot = slot;
	}
	if (data.current_period_end) {
		update.endsAt = new Date(data.current_period_end);
	}
	const sponsorship = await Sponsorship.findOneAndUpdate(filter, update, {
		new: true,
	});
	if (sponsorship?.entryId) {
		await Entry.findByIdAndUpdate(sponsorship.entryId, { sponsored: true });
	}
}

async function handleSponsorshipCanceled(
	data: WebhookData,
	onboardToken: string | undefined
): Promise<void> {
	const { Sponsorship, Entry } = await import("@updatenight/db");
	const filter = onboardToken
		? { onboardToken }
		: { polarSubscriptionId: data.id };
	const sponsorship = await Sponsorship.findOneAndUpdate(
		filter,
		{ status: "canceled" },
		{ new: true }
	);
	if (!sponsorship?.entryId) {
		return;
	}
	const otherActive = await Sponsorship.countDocuments({
		entryId: sponsorship.entryId,
		status: "active",
		_id: { $ne: sponsorship._id },
	});
	if (otherActive === 0) {
		await Entry.findByIdAndUpdate(sponsorship.entryId, { sponsored: false });
	}
}

async function handleSponsorshipOrder(
	data: WebhookData,
	onboardToken: string | undefined,
	slot: SponsorshipSlot | undefined,
	buyerEmail: string | undefined
): Promise<void> {
	const { Sponsorship, Entry } = await import("@updatenight/db");
	const filter = onboardToken ? { onboardToken } : { polarOrderId: data.id };
	const now = new Date();
	const endsAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
	const update: Record<string, unknown> = {
		status: "active",
		polarOrderId: data.id,
		startsAt: now,
		endsAt,
	};
	if (buyerEmail) {
		update.buyerEmail = buyerEmail;
	}
	if (slot) {
		update.slot = slot;
	}
	const sponsorship = await Sponsorship.findOneAndUpdate(filter, update, {
		new: true,
		upsert: !onboardToken,
	});
	if (sponsorship?.entryId) {
		await Entry.findByIdAndUpdate(sponsorship.entryId, { sponsored: true });
	}
}

async function handleSponsorshipWebhook(
	type: string,
	data: WebhookData
): Promise<void> {
	const onboardToken =
		data.metadata?.onboardToken ?? data.product?.metadata?.onboardToken;
	const slot = (data.metadata?.slot ?? data.product?.metadata?.slot) as
		| SponsorshipSlot
		| undefined;
	const buyerEmail = data.customer?.email;

	if (type === "subscription.created" || type === "subscription.updated") {
		await handleSponsorshipSubscription(data, onboardToken, slot, buyerEmail);
		return;
	}
	if (type === "subscription.canceled") {
		await handleSponsorshipCanceled(data, onboardToken);
		return;
	}
	if (type === "order.created" || type === "order.paid") {
		await handleSponsorshipOrder(data, onboardToken, slot, buyerEmail);
	}
}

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

export async function createSponsorshipCheckout(
	slot: SponsorshipSlot,
	onboardToken: string,
	successUrl: string
): Promise<{ url: string }> {
	const polar = getClient();
	const productId = SPONSORSHIP_PRODUCT_IDS[slot];
	if (!productId) {
		throw new Error(`No product ID for sponsorship slot: ${slot}`);
	}

	const checkout = await polar.checkouts.create({
		products: [productId],
		successUrl,
		metadata: { type: "sponsorship", slot, onboardToken },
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

async function maybeSendFoundingThankYou(userId: string): Promise<void> {
	try {
		const { client } = await import("@updatenight/db");
		const userDoc = await client
			.db()
			.collection("user")
			.findOne({ id: userId });
		if (userDoc?.email) {
			// biome-ignore lint/suspicious/noExplicitAny: dynamic import of email package
			const emailPkg = await import("@updatenight/email" as any);
			await emailPkg.sendFoundingThankYou({
				email: userDoc.email as string,
				name: userDoc.name as string | undefined,
			});
		}
	} catch {
		// failing email must not break webhook response
	}
}

export async function handleWebhook(req: Request): Promise<void> {
	const secret = process.env.POLAR_WEBHOOK_SECRET;
	if (!secret) {
		throw new Error("Polar webhook secret is not configured");
	}
	const raw = await req.text();
	const event = validateEvent(
		raw,
		Object.fromEntries(req.headers.entries()),
		secret
	);
	const incoming = event.data as WebhookData & {
		customer?: { email?: string; externalId?: string | null };
		currentPeriodEnd?: Date | null;
	};
	const body = {
		type: event.type,
		data: {
			...incoming,
			customer_external_id: incoming.customer?.externalId ?? undefined,
			current_period_end: incoming.currentPeriodEnd?.toISOString(),
		},
	};
	const { Subscription } = await import("@updatenight/db");
	const { type, data } = body;

	const isSponsorshipEvent =
		data.product?.metadata?.type === "sponsorship" ||
		data.metadata?.type === "sponsorship" ||
		!!data.metadata?.onboardToken ||
		!!data.product?.metadata?.onboardToken;

	if (isSponsorshipEvent) {
		await handleSponsorshipWebhook(type, data);
		return;
	}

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

		if (tier === "lifetime") {
			await maybeSendFoundingThankYou(userId);
		}
	}

	if (type === "subscription.canceled") {
		const userId = data.customer_external_id;
		if (!userId) {
			return;
		}
		await Subscription.findOneAndUpdate({ userId }, { status: "canceled" });
	}
}
