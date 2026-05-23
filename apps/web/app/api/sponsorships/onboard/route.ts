import { connectMongo, Sponsorship } from "@updatenight/db";
import { NextResponse } from "next/server";

interface OnboardBody {
	adCopy?: string;
	companyName?: string;
	ctaText?: string;
	ctaUrl?: string;
	logoUrl?: string;
	token?: string;
	websiteUrl?: string;
}

export async function POST(request: Request) {
	const body = (await request.json()) as OnboardBody;
	const { token, ...fields } = body;

	if (!token) {
		return NextResponse.json({ message: "Missing token" }, { status: 400 });
	}

	await connectMongo();
	const sponsorship = await Sponsorship.findOne({ onboardToken: token });

	if (!sponsorship) {
		return NextResponse.json({ message: "Invalid token" }, { status: 404 });
	}

	const update: Record<string, unknown> = {};
	if (fields.companyName !== undefined) {
		update.companyName = fields.companyName;
	}
	if (fields.websiteUrl !== undefined) {
		update.websiteUrl = fields.websiteUrl;
	}
	if (fields.logoUrl !== undefined) {
		update.logoUrl = fields.logoUrl;
	}
	if (fields.ctaText !== undefined) {
		update.ctaText = fields.ctaText;
	}
	if (fields.ctaUrl !== undefined) {
		update.ctaUrl = fields.ctaUrl;
	}
	if (fields.adCopy !== undefined) {
		update.adCopy = fields.adCopy;
	}

	await Sponsorship.findOneAndUpdate({ onboardToken: token }, update);

	return NextResponse.json({ ok: true });
}
