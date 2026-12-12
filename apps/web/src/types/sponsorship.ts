import type { SponsorSlotInfo } from "@updatenight/config/sponsor-plans";

/** One placement in GET /api/sponsorships/slots. */
export interface SlotAvailability extends SponsorSlotInfo {
	hidden?: boolean;
	name?: string;
	perKind?: boolean;
}

export interface SlotsResponse {
	newsletter: SlotAvailability;
	platinum: SlotAvailability;
	spotlight: SlotAvailability;
	starter: SlotAvailability;
}
