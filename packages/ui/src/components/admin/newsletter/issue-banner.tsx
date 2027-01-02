"use client";

import {
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import type { AdminIssueDetail, NewsletterApi } from "./newsletter-api";
import { useNewsletterWrite } from "./newsletter-parts";

const NONE_YET =
	"This draft has no banner yet. One is made by itself within a few minutes. If that fails, the issue goes out without it.";

function buttonText(busy: boolean, made: boolean): string {
	if (busy) {
		return "Making it…";
	}
	return made ? "Make again" : "Make the banner";
}

/**
 * The picture on top of a draft, with a button for another drawing of it. An
 * issue that went out keeps the one it has; the preview of its email shows
 * it.
 */
export function IssueBannerSection({
	api,
	issue,
}: {
	api: NewsletterApi;
	issue: AdminIssueDetail;
}) {
	const { busy, run } = useNewsletterWrite();
	const { banner } = issue;
	// A For You issue is another one for each member, so it has no banner.
	if (issue.status !== "draft" || issue.kind === "for-you") {
		return null;
	}
	return (
		<AdminSection
			description="Shown on top of the email, in the feed, in the list of issues and when somebody shares the issue. It stays as it is once the issue goes out."
			title="Banner"
		>
			{banner ? (
				<AdminPanel className="p-2 sm:p-3">
					<img
						alt={banner.alt}
						className="h-auto w-full rounded-xl"
						height={banner.height}
						src={banner.url}
						width={banner.width}
					/>
				</AdminPanel>
			) : (
				<p className="text-[14px] text-foreground/60">{NONE_YET}</p>
			)}
			<div>
				<Button
					disabled={busy !== null}
					onClick={() =>
						run("banner", () => api.makeBanner(issue.id), {
							failure: "The banner could not be made",
							success: "New banner made",
						})
					}
					size="sm"
					variant="secondary"
				>
					{buttonText(busy === "banner", banner !== undefined)}
				</Button>
			</div>
		</AdminSection>
	);
}
