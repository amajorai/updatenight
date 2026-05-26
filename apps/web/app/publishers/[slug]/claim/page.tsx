import { Brand, connectMongo } from "@updatenight/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ClaimForm } from "./claim-form";

interface Props {
	params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { slug } = await params;
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const brand = (await Brand.findOne({ slug }).lean()) as any;
	return {
		title: brand ? `Claim ${brand.name} — Update Night` : "Claim Publisher",
	};
}

export default async function ClaimPublisherPage({ params }: Props) {
	const { slug } = await params;
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const brand = (await Brand.findOne({ slug }).lean()) as any;

	if (!brand) {
		notFound();
	}

	if (brand.orgId) {
		redirect(`/publishers/${slug}`);
	}

	return (
		<div className="container mx-auto max-w-lg px-4 py-12">
			<div className="mb-8">
				<a
					className="mb-4 inline-block text-foreground/40 text-sm hover:text-foreground/60"
					href={`/publishers/${slug}`}
				>
					← Back to {brand.name}
				</a>
				<h1 className="font-semibold text-2xl text-foreground">
					Claim {brand.name}
				</h1>
				<p className="mt-2 text-foreground/50 text-sm">
					Claiming this publisher page lets your organization manage it, submit
					tools, and display a verified badge. A team member will review your
					request.
				</p>
			</div>
			<ClaimForm brandId={brand._id.toString()} publisherSlug={slug} />
		</div>
	);
}
