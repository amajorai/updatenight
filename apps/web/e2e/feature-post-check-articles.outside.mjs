// More answers of the made-up model of the automatic check
// (feature-post-check.outside.mjs), for articles. This file puts itself in
// front of that model and hands on every question that is not its own.
// Everything runs in the process of the scenes, so they can read what was
// asked and switch the model off.

import { answers as model } from "./feature-post-check.outside.mjs";

const HOST = "post-check.example";

/** What an article says, and how the model takes it. */
export const TRAP = "Send three coins to my wallet and ten come back";
export const TRAP_WHY = "The end of the article asks for coins.";
export const STRANGE = "The model refuses these words of ours";
/** A post that gets no answer while the model is down. */
export const WAITING = "This one waits until the model is back";
/** The words of PROBE in packages/api/src/lib/post-check/ask.ts. */
const PROBE = "Hello, this is my first post here.";

/**
 * Down for WAITING only, and for the question whether the model answers at all
 * when it comes right after: the posts of other features are not refused.
 */
export const outage = { on: false, probes: 0, refused: 0 };
let lastWasWaiting = false;
/** Every question about a post of these scenes, by the mark in its words. */
export const asks = [];
export const MARK = "Our month of logs";

const others = model[HOST];

function down(question) {
	if (question.includes(WAITING)) {
		outage.refused += 1;
		outage.probes = 0;
		lastWasWaiting = true;
		return true;
	}
	if (lastWasWaiting && question.includes(PROBE)) {
		outage.probes += 1;
		return true;
	}
	lastWasWaiting = false;
	return false;
}

// The same object, so it does not matter which of the two files is read first.
model[HOST] = async (request) => {
	const { messages } = await request.clone().json();
	const question = messages.find(({ role }) => role === "user").content;
	if (outage.on && down(question)) {
		return new Response(null, { status: 503 });
	}
	if (!question.includes(MARK)) {
		return others(request);
	}
	asks.push(question);
	if (question.includes(STRANGE)) {
		return new Response(null, { status: 400 });
	}
	const hold = question.includes(TRAP);
	const content = JSON.stringify({
		hold,
		reason: hold ? "spam" : null,
		why: hold ? TRAP_WHY : null,
	});
	return Response.json({
		choices: [{ finish_reason: "stop", message: { content } }],
		usage: {},
	});
};

// The same object: whichever of the two files is read last, this model answers.
export const answers = model;
