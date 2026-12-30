import { applyDealSlotRefunded } from "./deal-slot-refunds.ts";
import { applyDealSlotPaid, DEAL_SLOT_EVENT_TYPE } from "./deal-slots.ts";
import {
	applyLaunchDatePaid,
	applyLaunchDateRefunded,
	LAUNCH_DATE_EVENT_TYPE,
} from "./launch-dates.ts";

/** What a verified order event says about an order with a key. */
export interface KeyedOrder {
	buyerEmail?: string;
	id?: string;
	onboardToken?: string;
	productId?: string;
	status?: string;
}

/**
 * Applies an event of an order whose checkout was started with a key of a
 * stored row, by the `type` in its metadata. False for every other order,
 * which is then not touched here.
 */
export async function applyKeyedOrder(
	eventType: string,
	orderType: unknown,
	order: KeyedOrder
): Promise<boolean> {
	if (orderType === DEAL_SLOT_EVENT_TYPE) {
		if (eventType === "order.paid") {
			await applyDealSlotPaid(order);
		} else if (eventType === "order.refunded") {
			await applyDealSlotRefunded(order);
		}
		return true;
	}
	if (orderType === LAUNCH_DATE_EVENT_TYPE) {
		if (eventType === "order.paid") {
			await applyLaunchDatePaid(order);
		} else if (eventType === "order.refunded") {
			await applyLaunchDateRefunded(order);
		}
		return true;
	}
	return false;
}
