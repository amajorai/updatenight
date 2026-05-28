import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { serverFetch } from "@/src/lib/server-api";
import { ClaimForm } from "./claim-form";

interface Props {
	params: Promise<{ slug: string }>;
}

interface ApiBrand {
	_id: string;
	name: string;
	orgId?: string;
	slug: string;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { slug } = await params;
	try {
		const brand = await serverFetch<ApiBrand>(`/api/brands/${slug}`);
		return {
			title: `Claim ${brand.name} — Update Night`,
		};
	} catch {
		return { title: "Claim Publisher" };
	}
}

export default async function ClaimPublisherPage({ params }: Props) {
	const { slug } = await params;

	let brand: ApiBrand;
	try {
		brand = await serverFetch<ApiBrand>(`/api/brands/${slug}`);
	} catch {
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
			<ClaimForm publisherSlug={slug} />
		</div>
	);
}
