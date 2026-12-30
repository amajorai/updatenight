import { zValidator } from "@hono/zod-validator";
import type { LaunchRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { isLaunchDay, launchDayOf } from "@updatenight/types/launches";
import { Hono } from "hono";
import { z } from "zod";
import { askedLike, likeUpdate } from "../lib/asked-like.ts";
import {
	bookFree,
	cancelLaunch,
	dropHold,
	holdPaid,
	keepCheckoutUrl,
	moveLaunch,
} from "../lib/launch-booking.ts";
import {
	currentLaunches,
	ownLaunches,
	pastLaunches,
	placesPerDay,
} from "../lib/launches-store.ts";
import {
	admitLaunchCheckout,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { LISTED } from "./community-visibility.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// The launchpad: projects launch on a chosen day, a fixed number per day.
// Mounted at /launches.
const launches = new Hono<AppEnv>();

const UNAUTHORIZED = { error: "Unauthorized" } as const;
const NOT_FOUND = { error: "Launch not found." } as const;

const daySchema = z.string().refine(isLaunchDay, "Choose a day.");
const listQuery = z.object({ before: daySchema.optional() });
const bookInput = z.object({
	day: daySchema,
	projectId: z.string().refine(isObjectId, "Choose a project."),
});
const moveInput = z.object({ day: daySchema });
/** `paid=1`: the person confirmed that a paid place is given up. */
const cancelQuery = z.object({ paid: z.literal("1").optional() });

/** Whether launch days are sold. Read per request, like the checkout does. */
async function forSale(): Promise<boolean> {
	const { launchDatesForSale } = await import(
		"@updatenight/payments/launch-dates"
	);
	return launchDatesForSale();
}

/** One launch of this person, or null: nobody learns of another's launch. */
async function ownLaunchOf(
	id: string,
	ownerId: string
): Promise<LaunchRecord | null> {
	if (!isObjectId(id)) {
		return null;
	}
	const { Launch } = await import("@updatenight/db");
	return Launch.findOne({ _id: id, ownerId }).lean<LaunchRecord | null>();
}

// Today and the next days, and the past days a page at a time. With
// `before`, only the past days before that one.
launches.get("/", zValidator("query", listQuery), async (c) => {
	const { before } = c.req.valid("query");
	const today = launchDayOf(new Date());
	const viewerId = c.get("user")?.id;
	const [current, past] = await Promise.all([
		before ? { launches: [], upcoming: [] } : currentLaunches(today, viewerId),
		pastLaunches(before && before < today ? before : today, viewerId),
	]);
	return c.json({ today, ...current, ...past });
});

launches.get("/days", async (c) => {
	const now = new Date();
	const today = launchDayOf(now);
	const [days, paid] = await Promise.all([placesPerDay(today, now), forSale()]);
	return c.json({ today, paid, days });
});

launches.get("/mine", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json(UNAUTHORIZED, 401);
	}
	const now = new Date();
	return c.json({
		launches: await ownLaunches(user.id, launchDayOf(now), now),
	});
});

launches.post(
	"/",
	requireUserMiddleware(),
	zValidator("json", bookInput),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json(UNAUTHORIZED, 401);
		}
		if (await overWriteBudget("launch", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const { day, projectId } = c.req.valid("json");
		const booked = await bookFree(user.id, projectId, day, new Date());
		if (booked.refused) {
			const { status, ...refusal } = booked.refused;
			return c.json(refusal, status);
		}
		return c.json({ id: booked.launch._id.toString(), day }, 201);
	}
);

// Starts the payment for a day. The place is kept while the checkout is
// open; the verified payment event schedules the launch.
launches.post(
	"/checkout",
	requireUserMiddleware(),
	zValidator("json", bookInput),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json(UNAUTHORIZED, 401);
		}
		if (!(await forSale())) {
			return c.json({ error: "Not Found" }, 404);
		}
		try {
			await admitLaunchCheckout(user.id);
		} catch (error) {
			if (error instanceof PublicWriteLimitError) {
				return c.json(TOO_MANY_WRITES, 429);
			}
			throw error;
		}
		const { day, projectId } = c.req.valid("json");
		// A plan that includes a launch day (issue #158) belongs here, before
		// a place is held: it would schedule the paid place without a checkout.
		const held = await holdPaid(user.id, projectId, day, new Date());
		if (held.refused) {
			const { status, ...refusal } = held.refused;
			return c.json(refusal, status);
		}
		const { launch } = held;
		if (launch.checkoutUrl) {
			return c.json({ url: launch.checkoutUrl });
		}
		const { CheckoutNotConfiguredError, createLaunchDateCheckout } =
			await import("@updatenight/payments/launch-dates");
		try {
			const { url } = await createLaunchDateCheckout(
				launch.checkoutKey as string,
				`${process.env.CORS_ORIGIN ?? ""}/launches/new?paid=1`
			);
			await keepCheckoutUrl(launch, url);
			return c.json({ url });
		} catch (error) {
			// No checkout was started, so the place that waited is free again.
			await dropHold(launch);
			if (error instanceof CheckoutNotConfiguredError) {
				return c.json(
					{ error: "Checkout is not configured.", reason: "not_configured" },
					503
				);
			}
			return c.json({ error: "The checkout could not start. Try again." }, 502);
		}
	}
);

launches.patch(
	"/:id",
	requireUserMiddleware(),
	zValidator("json", moveInput),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json(UNAUTHORIZED, 401);
		}
		const launch = await ownLaunchOf(c.req.param("id"), user.id);
		if (!launch) {
			return c.json(NOT_FOUND, 404);
		}
		if (await overWriteBudget("launch", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const moved = await moveLaunch(launch, c.req.valid("json").day, new Date());
		if (moved.refused) {
			const { status, ...refusal } = moved.refused;
			return c.json(refusal, status);
		}
		return c.json({ id: moved.launch._id.toString(), day: moved.launch.day });
	}
);

launches.delete(
	"/:id",
	requireUserMiddleware(),
	zValidator("query", cancelQuery),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json(UNAUTHORIZED, 401);
		}
		const launch = await ownLaunchOf(c.req.param("id"), user.id);
		if (!launch) {
			return c.json(NOT_FOUND, 404);
		}
		if (await overWriteBudget("launch", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const paidKnown = c.req.valid("query").paid === "1";
		const refused = await cancelLaunch(launch, paidKnown, new Date());
		if (refused) {
			const { status, ...refusal } = refused;
			return c.json(refusal, status);
		}
		return c.json({ success: true });
	}
);

// A vote, or taking it back. Only on the launch day, so the order of a past
// day never changes.
launches.post("/:id/like", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json(UNAUTHORIZED, 401);
	}
	const id = c.req.param("id");
	if (!isObjectId(id)) {
		return c.json(NOT_FOUND, 404);
	}
	const { Launch, ShowcaseProject } = await import("@updatenight/db");
	const row = await Launch.findOne({
		_id: id,
		status: "scheduled",
	}).lean<LaunchRecord | null>();
	const listed =
		row && (await ShowcaseProject.exists({ _id: row.projectId, ...LISTED }));
	if (!(row && listed)) {
		return c.json(NOT_FOUND, 404);
	}
	if (await overWriteBudget("like", user.id)) {
		return c.json(TOO_MANY_WRITES, 429);
	}
	const liked = (await askedLike(c)) ?? !row.likedBy.includes(user.id);
	const updated = await Launch.findOneAndUpdate(
		{ _id: id, status: "scheduled", day: launchDayOf(new Date()) },
		likeUpdate(liked, user.id),
		{ new: true }
	)
		.select("likedBy")
		.lean<Pick<LaunchRecord, "likedBy"> | null>();
	if (!updated) {
		return c.json(
			{ error: "Votes count on the launch day only.", reason: "not_today" },
			409
		);
	}
	return c.json({ liked, likeCount: updated.likedBy.length });
});

export { launches };
