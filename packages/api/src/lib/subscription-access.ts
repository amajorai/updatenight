// The rules live in the config package, so the API, the billing package and
// the auth package all read a subscription the same way.
export {
	isSubscriptionCurrentlyActive,
	type SubscriptionAccess,
	tierOfSubscription,
} from "@updatenight/config";
