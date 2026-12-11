import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { isNotFoundError } from "@/src/lib/api-error";
import { getServerSession } from "@/src/lib/auth-server";
import { utilityPageMetadata } from "@/src/lib/seo/pages";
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
		return utilityPageMetadata(
			`Claim ${brand.name}`,
			`/publishers/${encodeURIComponent(slug)}/claim`
		);
	} catch {
		return utilityPageMetadata(
			"Claim Publisher",
			`/publishers/${encodeURIComponent(slug)}/claim`
		);
	}
}

export default async function ClaimPublisherPage({ params }: Props) {
	const { slug } = await params;

	let brand: ApiBrand;
	try {
		brand = await serverFetch<ApiBrand>(`/api/brands/${slug}`);
	} catch (error) {
		if (isNotFoundError(error)) {
			notFound();
		}
		throw error;
	}

	if (brand.orgId) {
		redirect(`/publishers/${slug}`);
	}

	// A claim needs an account and an organization: send a visitor to sign in
	// first and bring them back here, instead of showing a form that cannot send.
	if (!(await getServerSession())) {
		redirect(
			`/login?redirect=${encodeURIComponent(`/publishers/${slug}/claim`)}`
		);
	}

	return (
		<PageShell width="narrow">
			<PageHeader
				breadcrumbs={
					<Link
						className={cn(
							buttonVariants({ size: "sm", variant: "ghost" }),
							"-ml-2 text-muted-foreground"
						)}
						href={`/publishers/${slug}`}
					>
						<ArrowLeft data-icon="inline-start" />
						{brand.name}
					</Link>
				}
				className="mb-8"
				subtitle="Your publisher team manages this page, submits tools and gets a verified badge. A team member reviews each request."
				title={`Claim ${brand.name}`}
			/>
			<ClaimForm publisherSlug={slug} />
		</PageShell>
	);
}
