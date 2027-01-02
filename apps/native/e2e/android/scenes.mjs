// What a person does in the phone app, for walk.mjs. Each scene starts on its
// own page, so one that fails does not stop the others.

import assert from "node:assert/strict";

import { endSignIns, freeze, LONG_ALT, PASSWORD } from "./data.mjs";
import {
	connect,
	dark,
	forget,
	hold,
	internet,
	largeText,
	open,
	press,
	pull,
	see,
	seeNo,
	shot,
	sleep,
	swipeLeft,
	swipeUp,
	tap,
	type,
	typeCode,
} from "./phone.mjs";
import { freshCode, wrongCode } from "./totp.mjs";

const NO_CONNECTION =
	"Could not reach Update Night. Check your connection and try again.";
const CHECK_MISSING = "Please wait for the security check, then try again.";
const CHECK_FAILED = /^The security check failed/;
const HEART = "Like this post";
const LIKED = "Unlike: Like this post";
const FEED_POST = /^Photos of the reader: four$/;

/** Sends the form from its last field; the security check can need a moment. */
async function send(field, done) {
	for (let attempt = 0; attempt < 6; attempt += 1) {
		press("enter");
		await sleep(3);
		const waiting = await see(CHECK_MISSING, 1).catch(() => null);
		if (!waiting) {
			return await done();
		}
		await sleep(3);
		await tap(CHECK_MISSING);
		await field();
	}
	throw new Error("the security check never finished");
}

async function enter(email, password, done) {
	await type(0, email);
	await type(1, password);
	await send(() => type(1, password), done);
}

const signIn = (email, done, password = PASSWORD) =>
	enter(email, password, done);

async function isSignedInAs(name) {
	await open("/profile");
	await see(name);
}

async function signedIn(person) {
	forget();
	await open("/sign-in", { cold: true });
	await see("Welcome back");
	await signIn(person.email, () => seeNo("Welcome back"));
	await isSignedInAs(person.name);
}

async function signOut() {
	await open("/profile");
	swipeUp();
	await sleep(1);
	await tap("Sign out");
	await seeNo("Sign out");
}

const photos = async ({ posts }) => {
	await open("/", { cold: true });
	await see(FEED_POST);
	shot("home");
	await open(`/post/${posts.four}`);
	await see("Photo 1 of 4 from Bo Harbour");
	await see(LONG_ALT);
	await sleep(2);
	shot("post-four-photos");
	await tap("Photo 1 of 4 from Bo Harbour");
	await see("1 of 4");
	swipeLeft();
	await see("2 of 4");
	await sleep(1);
	shot("photo-open");
	press("back");
	await seeNo("2 of 4");
	// Back closes the photo, not the post.
	await see(LONG_ALT);
	await open(`/post/${posts.gone}`);
	await see("Photos of the reader: gone");
	await seeNo("Photo 1 of 1 from Bo Harbour");
	shot("post-photo-gone");
};

const article = async ({ article: id }) => {
	await open(`/post/${id}`, { cold: true });
	await see("Why most agents fail on the boring part");
	await see(/min read$/);
	shot("article-card");
};

const wrongPassword = async ({ people: { ada } }) => {
	forget();
	await open("/sign-in", { cold: true });
	await see("Welcome back");
	await sleep(4);
	shot("sign-in");
	await signIn(
		ada.email,
		() => see("The email or password is not right."),
		"Not-the-password-1",
	);
	shot("sign-in-wrong-password");
	// The next try gets a new security check by itself.
	await type(1, PASSWORD);
	await send(
		() => type(1, PASSWORD),
		() => seeNo("Welcome back"),
	);
	await isSignedInAs(ada.name);
	shot("profile");
	await open("/profile", { cold: true });
	await see(ada.name);
};

const signUp = async () => {
	forget();
	await open("/sign-in?mode=sign-up", { cold: true });
	await see("Create your account");
	await type(0, "Nova");
	await type(1, "nova@example.com");
	await type(2, PASSWORD);
	await sleep(1);
	shot("sign-up");
	await send(
		() => type(2, PASSWORD),
		() => seeNo("Create your account"),
	);
	await isSignedInAs("Nova");
};

const reactions = async ({ people: { ada, bo }, posts }) => {
	await signedIn(ada);
	await open(`/post/${posts.one}`);
	await tap(HEART);
	await see(LIKED);
	await hold(LIKED);
	await see("More emoji");
	shot("reaction-tray");
	// The second one is the fire; the dump can lose the emoji itself.
	await tap(/^React with /, { nr: 1 });
	await see(/, 1 reaction$/);
	// Letting go after the hold has not taken the like back.
	await see(LIKED);
	shot("reaction-chip");
	const saved = await bo.call(
		"POST",
		`/community/feed/${posts.one}/reactions`,
		{ emoji: "🔥", on: true },
	);
	assert.ok(saved?.reactions, "Bo could not react");
	pull();
	await see(/, 2 reactions$/);
	await tap("See who reacted");
	await see("@ada");
	await see("@bo-harbour");
	shot("who-reacted");
	press("back");
	await seeNo("@ada");
	// It is on the server, not only on this screen.
	await open(`/post/${posts.one}`, { cold: true });
	await see(/, 2 reactions$/);
	await see(LIKED);
};

const saves = async ({ entry, people: { ada } }) => {
	await signedIn(ada);
	await open(`/entry/${entry.kind}/${entry.slug}`);
	await tap("Save");
	await see("Saved");
	shot("tool-saved");
	await open("/saved");
	await see(entry.name);
	await see(/Saved .+/);
	shot("saved");
	// Another device ended every sign-in: the page says so and asks again.
	endSignIns(ada);
	pull();
	await see("Your saved tools");
	shot("saved-sign-in-ended");
};

const twoStep = async ({ people: { cy }, twoStep: { codes, secret } }) => {
	forget();
	await open("/sign-in", { cold: true });
	await see("Welcome back");
	await signIn(cy.email, () => see("Confirm it is you"));
	await sleep(1);
	shot("second-step");
	await typeCode(wrongCode(secret));
	await see("That code is not right. Check the app and try again.");
	shot("second-step-wrong");
	await typeCode(await freshCode(secret));
	await seeNo("Confirm it is you");
	await isSignedInAs(cy.name);
	await signOut();
	await open("/sign-in", { cold: true });
	await see("Welcome back");
	await signIn(cy.email, () => see("Confirm it is you"));
	await tap("Use a recovery code");
	await see("Recovery code");
	await type(0, codes[0]);
	shot("recovery-code");
	press("enter");
	await seeNo("Confirm it is you");
	await isSignedInAs(cy.name);
};

const lostConnection = async ({ entry, people: { ada }, posts }) => {
	forget();
	try {
		await open("/", { cold: true });
		await see(FEED_POST);
		connect(false);
		pull();
		await sleep(10);
		// What was there stays.
		await see(FEED_POST);
		await open(`/post/${posts.four}`);
		await see(NO_CONNECTION);
		shot("no-connection");
		connect(true);
		await tap("Try again");
		await see(LONG_ALT);
		connect(false);
		await open("/", { cold: true });
		await see(NO_CONNECTION);
		shot("no-connection-start");
		connect(true);
		await tap("Try again");
		await see(FEED_POST);
		await open("/sign-in", { cold: true });
		await see("Welcome back");
		await sleep(6);
		connect(false);
		await signIn(ada.email, () => see(NO_CONNECTION));
		shot("sign-in-no-connection");
		connect(true);
		// A server that never answers: the app gives up after 30 seconds.
		await open("/profile", { cold: true });
		await see("Create account");
		freeze(true);
		await open(`/entry/${entry.kind}/${entry.slug}`);
		await see(NO_CONNECTION, 50);
		freeze(false);
		await tap("Try again");
		await see("Save");
	} finally {
		freeze(false);
		connect(true);
	}
};

const linksAndSearch = async () => {
	await open("/search?q=photos", { cold: true });
	await see(FEED_POST);
	// A link into a page that is open already: its words win over the old ones.
	await open("/search?q=boring");
	await see("boring");
	await seeNo(FEED_POST);
	// The old words would come back after a moment.
	await sleep(3);
	await see("boring");
	shot("search-from-a-link");
	await open("/directory");
	await see("Filter tools");
	await open("/directory?kind=skill");
	await see("Filter skills");
	await sleep(3);
	await see("Filter skills");
};

const signOutAlone = async ({ people: { ada } }) => {
	await signedIn(ada);
	try {
		swipeUp();
		await sleep(1);
		connect(false);
		await tap("Sign out");
		await see("Create account");
		shot("signed-out-no-connection");
	} finally {
		connect(true);
	}
	// The phone has forgotten the sign-in, not only this page.
	await open("/profile", { cold: true });
	await see("Create account");
};

const securityCheck = async ({ people: { ada } }) => {
	forget();
	try {
		internet(false);
		await sleep(3);
		await open("/sign-in", { cold: true });
		await see(CHECK_FAILED);
		shot("security-check-failed");
		internet(true);
		await sleep(10);
		await tap(CHECK_FAILED);
		await sleep(6);
		await seeNo(CHECK_FAILED);
		await signIn(ada.email, () => seeNo("Welcome back"));
		await isSignedInAs(ada.name);
	} finally {
		internet(true);
	}
};

const looks = async ({ entry, people: { ada }, posts }) => {
	const walk = async (look) => {
		for (const [name, route, words] of [
			["home", "/", FEED_POST],
			["post", `/post/${posts.one}`, "Photo 1 of 1 from Bo Harbour"],
			["tool", `/entry/${entry.kind}/${entry.slug}`, /^Saved?$/],
			["profile", "/profile", ada.name],
		]) {
			await open(route, { cold: true });
			await see(words);
			await sleep(2);
			shot(`${look}-${name}`);
		}
		await open(`/post/${posts.one}`);
		await tap("Add reaction");
		await see("More emoji");
		shot(`${look}-tray`);
		press("back");
	};
	await signedIn(ada);
	try {
		dark(true);
		await walk("dark");
		dark(false);
		largeText(true);
		await walk("large");
	} finally {
		dark(false);
		largeText(false);
	}
};

export const scenes = {
	photos,
	article,
	"wrong password, then sign in": wrongPassword,
	"new account": signUp,
	"two-step sign-in": twoStep,
	"like and react": reactions,
	"save, and a sign-in that ended": saves,
	"lost connection": lostConnection,
	"links into an open page": linksAndSearch,
	"sign out without a connection": signOutAlone,
	"security check that cannot load": securityCheck,
	"dark and large text": looks,
};
