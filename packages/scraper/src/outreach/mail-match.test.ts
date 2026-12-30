import { describe, expect, it } from "bun:test";
import { hashEmail } from "./address.ts";
import { pickCandidate } from "./candidate.ts";
import { ingestReceived } from "./inbound.ts";
import {
	MAX_HELD,
	noteSentMailId,
	sesIdsIn,
	threadSubject,
} from "./mail-match.ts";
import { FIXED_NOW, newTarget, sendDeps } from "./memory-fixtures.ts";
import type { OutreachTarget } from "./types.ts";

const STRANGER = "someone@other-mailbox.example";
const TEN_DAYS_AGO = new Date(FIXED_NOW.getTime() - 10 * 24 * 3600 * 1000);
const mailIdOf = (at: number) => `0100018f00000000-test-00000${at}`;

/** The memory store with projects that got their first email ten days ago. */
async function setup(projects: { name: string; subject?: string }[]) {
	const { deps, memory, provider } = sendDeps(
		{},
		{
			directory: {
				isListed: () => Promise.resolve(false),
			} as unknown as ReturnType<typeof sendDeps>["deps"]["directory"],
			pages: { read: () => Promise.resolve("") } as unknown as ReturnType<
				typeof sendDeps
			>["deps"]["pages"],
		}
	);
	const { store } = memory;
	const targets: OutreachTarget[] = [];
	for (const [at, { name, subject }] of projects.entries()) {
		const target = await store.insertTarget({
			...newTarget(`founder@project-${at}.dev`),
			categoryUrl: "https://updatenight.com/tools",
			company: name,
			project: name,
		});
		await store.updateTarget(target.id, {
			firstSentAt: TEN_DAYS_AGO,
			status: "contacted",
		});
		await store.insertMessage({
			domain: target.domain,
			kind: "first",
			mailId: mailIdOf(at),
			providerId: `p-${at}`,
			segment: "P2",
			sentAt: new Date(TEN_DAYS_AGO.getTime() + at),
			sentBy: null,
			status: "sent",
			subject: subject ?? `Adding ${name} to Update Night?`,
			targetId: target.id,
			templateId: "P2-first",
			toHash: target.emailHash,
			toMasked: target.emailMasked,
		});
		targets.push(target);
	}
	let received = 0;
	return {
		memory,
		provider,
		targets,
		/** The project whose follow-up would go now, or null. */
		async nextFollowUp() {
			const candidate = await pickCandidate(deps, {
				allows: () => true,
				followUpBefore: FIXED_NOW,
				now: FIXED_NOW,
				state: await store.getState(),
			});
			return candidate?.target.project ?? null;
		},
		async receive(input: {
			from?: string;
			headers?: string[];
			subject?: string;
			text: string;
		}) {
			received += 1;
			const lines = [
				`From: Founder <${input.from ?? STRANGER}>`,
				`Subject: ${input.subject ?? "Hello"}`,
				`Message-ID: <reply-${received}@other-mailbox.example>`,
				...(input.headers ?? []),
				"Content-Type: text/plain; charset=utf-8",
				"",
				input.text,
				"",
			];
			const { reply } = await ingestReceived(
				{
					now: FIXED_NOW,
					source: { readObject: () => Promise.reject(new Error("unused")) },
					store,
				},
				{
					inboundId: `inbound-${received}`,
					kind: "inline",
					raw: new TextEncoder().encode(lines.join("\r\n")),
					spam: false,
					virus: false,
				}
			);
			if (!reply) {
				throw new Error("the reply was not stored");
			}
			return reply;
		},
		statuses: () => memory.targets.map(({ status }) => status),
	};
}

const TWO = [{ name: "Alphakit" }, { name: "Betakit" }];
const SAME_SUBJECT = "Your Engineer opening on Update Night";

describe("reading what a reply answers", () => {
	it("takes only ids of SES, the newest first", () => {
		const header = `<a@mail.example> <${mailIdOf(1)}@email.amazonses.com>\t<${mailIdOf(2)}@us-west-2.amazonses.com>`;
		expect(sesIdsIn(header)).toEqual([mailIdOf(2), mailIdOf(1)]);
		expect(sesIdsIn(`<${mailIdOf(1)}@amazonses.com.mail.example>`)).toEqual([]);
		expect(sesIdsIn(null)).toEqual([]);
	});

	it("takes reply and forward marks off a subject", () => {
		for (const subject of [
			"Alphakit on Update Night",
			"RE: Fwd: Alphakit on  Update Night",
			"[EXTERNAL] Re[2]: AW: Alphakit on Update Night",
		]) {
			expect(threadSubject(subject)).toBe("Alphakit on Update Night");
		}
	});
});

describe("a no from another address", () => {
	it("stops the project of the mail it answers", async () => {
		for (const name of ["In-Reply-To", "References"]) {
			const { memory, nextFollowUp, receive, statuses, targets } =
				await setup(TWO);
			const reply = await receive({
				headers: [`${name}: <${mailIdOf(0)}@email.amazonses.com>`],
				// The subject says another project: the answered mail counts first.
				subject: "Re: Adding Betakit to Update Night?",
				text: "No thanks.",
			});
			expect(reply).toMatchObject({
				needsPerson: false,
				targetId: targets[0]?.id,
			});
			expect(statuses()).toEqual(["stopped", "contacted"]);
			for (const address of ["founder@project-0.dev", STRANGER]) {
				expect(
					await memory.store.isSuppressed(hashEmail(address), "none.example")
				).toBe(true);
			}
			expect(await nextFollowUp()).toBe("Betakit");
		}
	});

	it("stops the project of its subject when only that is known", async () => {
		const { nextFollowUp, provider, receive, statuses } = await setup(TWO);
		const reply = await receive({
			subject: "RE: Adding Alphakit to Update Night?",
			text: "Please remove me.",
		});
		expect(statuses()).toEqual(["stopped", "contacted"]);
		expect(reply.actions.join("; ")).toContain("matched to Alphakit (f***@");
		expect(await nextFollowUp()).toBe("Betakit");
		expect(provider.sent).toEqual([]);
	});
});

describe("another answer from another address", () => {
	it("cancels the follow-up of its project and suppresses nobody", async () => {
		const { memory, receive, statuses } = await setup(TWO);
		await receive({
			subject: "Re: Adding Alphakit to Update Night?",
			text: "Yes, go ahead.",
		});
		expect(statuses()).toEqual(["done", "contacted"]);
		expect(memory.suppressions).toEqual([]);
	});

	it("does nothing when it is an out of office mail", async () => {
		const { receive, statuses } = await setup(TWO);
		const reply = await receive({
			headers: ["Auto-Submitted: auto-replied"],
			subject: "Re: Adding Alphakit to Update Night?",
			text: "I am away.",
		});
		expect(reply).toMatchObject({ needsPerson: false, targetId: null });
		expect(statuses()).toEqual(["contacted", "contacted"]);
	});
});

describe("a reply that fits no single project", () => {
	it("holds the follow-ups with that subject until a person handled it", async () => {
		const { memory, nextFollowUp, receive, statuses, targets } = await setup([
			{ name: "Alphakit", subject: SAME_SUBJECT },
			{ name: "Betakit", subject: SAME_SUBJECT },
			{ name: "Gammakit" },
		]);
		const reply = await receive({
			subject: `Re: ${SAME_SUBJECT}`,
			text: "No thanks.",
		});
		expect(reply).toMatchObject({ needsPerson: true, targetId: null });
		expect(reply.heldTargetIds.toSorted()).toEqual(
			[targets[0]?.id, targets[1]?.id].map(String).toSorted()
		);
		expect(reply.actions.at(-1)).toContain("follow-ups held: Betakit (f***@");
		// Held is not stopped: only a person decides that.
		expect(statuses()).toEqual(["contacted", "contacted", "contacted"]);
		expect(await nextFollowUp()).toBe("Gammakit");
		await memory.store.updateReply(reply.id, { handled: true });
		expect(await nextFollowUp()).toBe("Alphakit");
	});

	it("holds the project that the quoted mail or the subject names", async () => {
		const mails = [
			{
				text: "No thanks.\r\n\r\n> You're getting this because Betakit's website\r\n> lists this address for contact.",
			},
			{ text: "No thanks.\r\n\r\n> To: founder@project-1.dev" },
			{ subject: "About Betakit", text: "No thanks." },
			{ from: "colleague@project-1.dev", text: "Who are you?" },
		];
		for (const mail of mails) {
			const { nextFollowUp, receive, targets } = await setup(TWO);
			const reply = await receive(mail);
			expect(reply.needsPerson).toBe(true);
			expect(reply.heldTargetIds).toEqual([String(targets[1]?.id)]);
			expect(await nextFollowUp()).toBe("Alphakit");
		}
	});

	it("holds nothing when it points at nobody, and still asks a person", async () => {
		const { nextFollowUp, receive } = await setup(TWO);
		const reply = await receive({ text: "No thanks." });
		expect(reply).toMatchObject({ heldTargetIds: [], needsPerson: true });
		expect(await nextFollowUp()).toBe("Alphakit");
	});

	it("never lets one mail hold more than a few, and says so", async () => {
		const many = Array.from({ length: MAX_HELD + 3 }, (_, at) => ({
			name: `Kit${at}`,
			subject: SAME_SUBJECT,
		}));
		const { receive, statuses } = await setup(many);
		const ids = many.map((_, at) => `<${mailIdOf(at)}@email.amazonses.com>`);
		const reply = await receive({
			headers: [`References: ${ids.join(" ")}`],
			text: "No thanks.",
		});
		expect(reply.heldTargetIds).toHaveLength(MAX_HELD);
		expect(reply.actions).toContain("3 more could be meant and are not held");
		expect(new Set(statuses())).toEqual(new Set(["contacted"]));
	});
});

describe("learning the Message-ID of a sent mail", () => {
	const at = TEN_DAYS_AGO.toISOString();
	const learn = async (mail: Record<string, unknown>, type = "Delivery") => {
		const { memory } = await setup([{ name: "Alphakit" }]);
		const message = memory.messages[0];
		if (message) {
			message.mailId = null;
		}
		await noteSentMailId(memory.store, {
			mail: { messageId: mailIdOf(7), timestamp: at, ...mail },
			notificationType: type,
		});
		return message?.mailId;
	};

	it("goes by the useSend id, else by the address in that hour", async () => {
		const header = (value: string) => ({
			headers: [{ name: "X-Usesend-Email-ID", value }],
		});
		const destination = ["founder@project-0.dev"];
		expect(await learn(header("p-0"))).toBe(mailIdOf(7));
		expect(await learn({ destination })).toBe(mailIdOf(7));
		// Another mail of ours to the same address.
		expect(await learn({ destination, ...header("p-9") })).toBeNull();
		const timestamp = FIXED_NOW.toISOString();
		expect(await learn({ destination, timestamp })).toBeNull();
		expect(await learn({ destination }, "Received")).toBeNull();
	});
});
