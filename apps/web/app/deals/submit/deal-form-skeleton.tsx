"use client";

import { Card, CardContent } from "@updatenight/ui/components/card";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";

function FieldSample({ label }: { label: string }) {
	return (
		<div className="space-y-1.5">
			<p className="font-medium text-sm">{label}</p>
			<div className="h-9 w-full rounded-3xl bg-frame" />
		</div>
	);
}

/** The deal form while its link is checked: the heading and the fields. */
export function DealFormSkeleton({ className }: { className: string }) {
	return (
		<div className={className}>
			<ContentSkeleton className="mb-6" label="Loading your form">
				<p className="mb-1 font-medium text-xs">Name of the sale</p>
				<p className="font-medium text-[30px] leading-[1.04] sm:text-[40px]">
					List your deal
				</p>
				<p className="mt-3 max-w-xl text-[15px] leading-relaxed">
					Free to list. Runs from the first day of the sale to the last, in your
					own time zone.
				</p>
			</ContentSkeleton>
			<Card>
				<CardContent className="pt-6">
					<ContentSkeleton label="Loading the fields">
						<div className="space-y-4">
							<div className="grid gap-4 sm:grid-cols-2">
								<FieldSample label="Merchant" />
								<FieldSample label="Website" />
							</div>
							<FieldSample label="Headline" />
							<div className="grid gap-4 sm:grid-cols-2">
								<FieldSample label="Discount in percent" />
								<FieldSample label="Discount code" />
							</div>
							<FieldSample label="Kind" />
							<div className="grid gap-4 sm:grid-cols-2">
								<FieldSample label="Starts" />
								<FieldSample label="Ends" />
							</div>
							<FieldSample label="Link to the deal" />
							<div className="h-9 w-full rounded-full bg-frame" />
						</div>
					</ContentSkeleton>
				</CardContent>
			</Card>
		</div>
	);
}
