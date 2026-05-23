import type { Tier } from "@updatenight/types";
import { NextResponse } from "next/server";
import { getServerSession } from "@/src/lib/auth-server";

export async function POST(request: Request) {
	const session = await getServerSession();
	if (!session) {
		return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
	}

	const body = (await request.json()) as {
		tier?: Tier;
		period?: "monthly" | "yearly";
	};
	const { tier, period = "yearly" } = body;

	if (!tier) {
		return NextResponse.json({ message: "Missing tier" }, { status: 400 });
	}

	try {
		const { createCheckout } = await import("@updatenight/payments");
		const result = await createCheckout(session.user.id, tier, period);
		return NextResponse.json(result);
	} catch (err) {
		const message = err instanceof Error ? err.message : "Checkout failed";
		return NextResponse.json({ message }, { status: 500 });
	}
}
