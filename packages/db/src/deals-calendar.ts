/**
 * The yearly deals calendar: which state a campaign is in at a given time.
 * Shared by the campaign seed and the daily calendar job.
 */
import type { CampaignStatus } from "@updatenight/types/deals";

const STATUS_ORDER: Record<CampaignStatus, number> = {
	upcoming: 0,
	open: 1,
	closed: 2,
};

/**
 * "closed" from endsAt on, "open" from inviteAt on (invites go out and
 * deals are collected and shown), "upcoming" before that.
 */
export function campaignStatusAt(
	campaign: { endsAt: Date; inviteAt: Date },
	now: Date
): CampaignStatus {
	if (now.getTime() >= campaign.endsAt.getTime()) {
		return "closed";
	}
	if (now.getTime() >= campaign.inviteAt.getTime()) {
		return "open";
	}
	return "upcoming";
}

/**
 * The calendar only moves a campaign forward (upcoming, open, closed). An
 * admin who reopens a campaign by hand is not overruled until its dates
 * pass again.
 */
export function isLaterCampaignStatus(
	next: CampaignStatus,
	current: CampaignStatus
): boolean {
	return STATUS_ORDER[next] > STATUS_ORDER[current];
}
