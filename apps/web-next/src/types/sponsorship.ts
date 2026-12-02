export interface SlotAvailability {
	activeCount: number;
	available: boolean;
	maxSlots: number | null;
}

export interface SlotsResponse {
	newsletter: SlotAvailability;
	platinum: SlotAvailability;
	spotlight: SlotAvailability;
	starter: SlotAvailability;
}
