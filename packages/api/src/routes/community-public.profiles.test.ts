import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
} from "bun:test";
import {
	calls,
	EVENT_ID,
	findLog,
	id,
	NOW,
	publicProfile,
	resetCommunityFixtures,
	results,
	send,
	sequence,
	session,
	signedIn,
	storedEvent,
	storedProject,
} from "./community-public.fixtures.ts";

beforeAll(() => {
	setSystemTime(NOW);
});

afterAll(() => {
	setSystemTime();
});

beforeEach(resetCommunityFixtures);

describe("own builder profile", () => {
	const input = {
		accountType: "builder",
		displayName: " Ada L ",
		handle: "Ada-Builds",
		isPublic: true,
		skills: ["Rust", "rust"],
	};

	it("needs a signed-in user", async () => {
		expect((await send("GET", "/profile/self")).status).toBe(401);
		expect((await send("PUT", "/profile/self", input)).status).toBe(401);
	});

	it("refuses a handle another user holds before any write", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = { _id: id("profile-2") };
		const response = await send("PUT", "/profile/self", input);

		expect(response.status).toBe(409);
		expect(calls["BuilderProfile.findOne"]?.[0]?.[0]).toEqual({
			handle: "ada-builds",
			userId: { $ne: "user-1" },
		});
		expect(calls["BuilderProfile.findOneAndUpdate"]).toBeUndefined();
		expect(calls["CommunityPost.updateMany"]).toBeUndefined();
	});

	it("answers 409 when the handle is taken in a race (duplicate key)", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = Object.assign(
			new Error("E11000 duplicate key"),
			{ code: 11_000 }
		);
		const response = await send("PUT", "/profile/self", input);

		expect(response.status).toBe(409);
	});

	it("saves the normalized profile and carries name and handle to the user's work", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = {
			...publicProfile,
			displayName: "Ada L",
		};
		const response = await send("PUT", "/profile/self", input);

		expect(response.status).toBe(200);
		const [filter, update] = calls["BuilderProfile.findOneAndUpdate"]?.[0] as [
			Record<string, unknown>,
			{ $set: Record<string, unknown>; $setOnInsert: Record<string, unknown> },
		];
		expect(filter).toEqual({ userId: "user-1" });
		expect(update.$set).toMatchObject({
			displayName: "Ada L",
			handle: "ada-builds",
			skills: ["rust"],
		});
		expect(update.$setOnInsert).toEqual({ userId: "user-1" });
		expect(calls["CommunityPost.updateMany"]).toEqual([
			[
				{ authorId: "user-1" },
				{
					$set: {
						authorHandle: "ada-builds",
						authorName: "Ada L",
						ownerPublic: true,
					},
				},
			],
		]);
		expect(calls["ShowcaseProject.updateMany"]).toHaveLength(1);
		expect(calls["BuildEvent.updateMany"]).toHaveLength(1);
	});

	it("frees a handle from the links of whoever had it before", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = publicProfile;
		await send("PUT", "/profile/self", input);

		expect(calls["BuilderProfile.updateMany"]).toEqual([
			[
				{ earlierHandles: "ada-builds", userId: { $ne: "user-1" } },
				{ $pull: { earlierHandles: "ada-builds" } },
			],
		]);
	});

	it("removes the website when it comes empty, and keeps it when left out", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = publicProfile;
		const updateFor = async (body: Record<string, unknown>) => {
			const response = await send("PUT", "/profile/self", body);
			expect(response.status).toBe(200);
			return calls["BuilderProfile.findOneAndUpdate"]?.at(-1)?.[1] as {
				$set: Record<string, unknown>;
				$unset?: Record<string, unknown>;
			};
		};

		const cleared = await updateFor({ ...input, websiteUrl: "" });
		expect(cleared.$unset).toEqual({ websiteUrl: 1 });
		expect(cleared.$set).not.toHaveProperty("websiteUrl");

		const leftOut = await updateFor(input);
		expect(leftOut).not.toHaveProperty("$unset");
		expect(leftOut.$set).not.toHaveProperty("websiteUrl");

		const website = "https://ada.example/";
		const changed = await updateFor({ ...input, websiteUrl: website });
		expect(changed.$set.websiteUrl).toBe(website);
		expect(changed).not.toHaveProperty("$unset");
	});

	it("answers 409 for our own handle, but not to who has it", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = publicProfile;
		const house = { ...input, handle: "UpdateNight" };
		const refused = await send("PUT", "/profile/self", house);
		expect(refused.status).toBe(409);
		expect(calls["BuilderProfile.findOneAndUpdate"]).toBeUndefined();

		calls["BuilderProfile.findOne"] = [];
		results["BuilderProfile.findOne"] = sequence(null, {
			...publicProfile,
			handle: "updatenight",
		});
		const kept = await send("PUT", "/profile/self", house);
		expect(kept.status).toBe(200);
	});

	it("hides all of the user's work before it saves a private profile", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = {
			...publicProfile,
			isPublic: false,
		};
		await send("PUT", "/profile/self", { ...input, isPublic: false });

		for (const [key, owner] of [
			["CommunityPost.updateMany", "authorId"],
			["ShowcaseProject.updateMany", "ownerId"],
			["BuildEvent.updateMany", "organizerId"],
		] as const) {
			expect(calls[key]?.[0]).toEqual([
				{ [owner]: "user-1" },
				{ $set: { ownerPublic: false } },
			]);
			expect(
				(calls[key]?.[1]?.[1] as { $set: { ownerPublic: boolean } }).$set
					.ownerPublic
			).toBe(false);
		}
	});

	it("takes a profile off the map when it is saved without the switch", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = publicProfile;
		await send("PUT", "/profile/self", { ...input, mapPlace: "sg" });

		const [, update] = calls["BuilderProfile.findOneAndUpdate"]?.[0] as [
			unknown,
			{ $set: Record<string, unknown> },
		];
		expect(update.$set).toMatchObject({ mapPlace: "", onMap: false });
	});

	it("tells the owner, and only the owner, what they chose for the map", async () => {
		results["BuilderProfile.findOne"] = {
			...publicProfile,
			mapPlace: "sg",
			onMap: true,
		};
		results["ShowcaseProject.find"] = [];
		results["CommunityPost.find"] = [];
		const visitor = await (await send("GET", "/people/ada-builds")).json();
		expect(visitor.profile).not.toHaveProperty("mapPlace");
		expect(visitor.profile).not.toHaveProperty("onMap");

		session.viewer = signedIn;
		for (const path of ["/people/ada-builds", "/profile/self"]) {
			const own = await (await send("GET", path)).json();
			expect(own.profile).toMatchObject({ mapPlace: "sg", onMap: true });
		}
	});

	it("returns the user's own profile and every project of theirs", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["ShowcaseProject.find"] = [storedProject];
		const response = await send("GET", "/profile/self");
		const body = (await response.json()) as {
			profile: { handle: string };
			projects: unknown[];
		};

		expect(body.profile.handle).toBe("ada-builds");
		expect(body.projects).toHaveLength(1);
		expect(calls["ShowcaseProject.find"]?.[0]?.[0]).toEqual({
			ownerId: "user-1",
		});
	});
});

describe("events", () => {
	it("lists upcoming events by start, past events newest first", async () => {
		results["BuildEvent.find"] = [storedEvent];
		results["BuildEvent.countDocuments"] = 1;
		session.viewer = signedIn;
		const upcoming = await send("GET", "/events");
		const { items } = (await upcoming.json()) as {
			items: { joined: boolean; participantCount: number }[];
		};

		expect(calls["BuildEvent.find"]?.[0]?.[0]).toEqual({
			status: "published",
			ownerPublic: true,
			endsAt: { $gte: NOW },
		});
		expect(findLog.sort).toEqual({ startsAt: 1 });
		expect(items[0]).toMatchObject({ joined: true, participantCount: 2 });

		await send("GET", "/events?window=past&type=meetup");
		expect(calls["BuildEvent.find"]?.[1]?.[0]).toEqual({
			status: "published",
			ownerPublic: true,
			endsAt: { $lt: NOW },
			type: "meetup",
		});
		expect(findLog.sort).toEqual({ startsAt: -1 });

		await send("GET", "/events?window=all");
		expect(calls["BuildEvent.find"]?.[2]?.[0]).toEqual({
			status: "published",
			ownerPublic: true,
		});
	});

	it("shows one public event and hides the participant ids", async () => {
		results["BuildEvent.findOne"] = storedEvent;
		const response = await send("GET", `/events/${EVENT_ID}`);
		const text = await response.text();

		expect(JSON.parse(text)).toMatchObject({ id: EVENT_ID, joined: false });
		expect(text).not.toContain("user-3");
		expect((await send("GET", "/events/bad")).status).toBe(404);
	});

	const newEvent = {
		description: "Ship something",
		endsAt: "2026-06-03T12:00:00.000Z",
		mode: "online",
		startsAt: "2026-06-03T10:00:00.000Z",
		title: "Build night",
		type: "meetup",
	};

	it("refuses an event that starts in the past", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		const response = await send("POST", "/events", {
			...newEvent,
			startsAt: "2026-06-01T11:59:00.000Z",
		});

		expect(response.status).toBe(400);
		expect(calls["BuildEvent.create"]).toBeUndefined();
	});

	it("needs a public profile to host", async () => {
		session.viewer = signedIn;
		const response = await send("POST", "/events", newEvent);

		expect(response.status).toBe(409);
		expect(calls["BuildEvent.create"]).toBeUndefined();
	});

	it("creates the event under the profile of the host", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["BuildEvent.create"] = { _id: id(EVENT_ID) };
		const response = await send("POST", "/events", newEvent);

		expect(response.status).toBe(201);
		expect(calls["BuildEvent.create"]?.[0]?.[0]).toMatchObject({
			organizerHandle: "ada-builds",
			organizerId: "user-1",
			ownerPublic: true,
			startsAt: new Date(newEvent.startsAt),
		});
	});

	it("answers 409 when registration is closed and lets a participant leave", async () => {
		session.viewer = signedIn;
		const closed = await send("POST", `/events/${EVENT_ID}/join`);
		expect(closed.status).toBe(409);

		const notJoined = await send("POST", `/events/${EVENT_ID}/leave`);
		expect(notJoined.status).toBe(404);
		expect(calls["BuildEvent.findOneAndUpdate"]?.[1]?.[0]).toEqual({
			_id: EVENT_ID,
			status: "published",
			ownerPublic: true,
			participantIds: "user-1",
		});

		results["BuildEvent.findOneAndUpdate"] = { participantIds: ["user-3"] };
		const left = await send("POST", `/events/${EVENT_ID}/leave`);
		expect(await left.json()).toEqual({ participantCount: 1, joined: false });
		expect(calls["BuildEvent.findOneAndUpdate"]?.[2]?.[1]).toEqual({
			$pull: { participantIds: "user-1" },
		});
	});
});
