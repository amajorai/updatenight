// Shared wording for the outreach admin page. Times show in Singapore time
// on the server and in the browser alike, so the page renders the same.

const WHEN = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "short",
	timeZone: "Asia/Singapore",
});

export function formatWhen(iso: string | null): string {
	if (!iso) {
		return "Never";
	}
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? "Unknown" : `${WHEN.format(date)} SGT`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
	return `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`;
}

export const SEGMENT_LABELS: Record<string, string> = {
	F: "Founders (Builders)",
	J: "Hiring (jobs)",
	L: "Upcoming launch",
	P1: "Listed, unclaimed",
	P2: "Not listed yet",
	S: "Security advisory",
};

export const REPLY_CATEGORY_LABELS: Record<string, string> = {
	angry: "Angry",
	bounce: "Bounce",
	claim: "Wants to claim",
	legal: "Legal",
	money: "Asks about cost",
	"opt-out": "Opt-out",
	other: "Other",
	"out-of-office": "Out of office",
	partnership: "Partnership",
	press: "Press",
	"what-is": "Asks what this is",
	"where-from": "Asks where we found them",
	yes: "Yes",
};

/** The approved replies (R1 to R6) by what each one answers. */
export const REPLY_TEMPLATE_OPTIONS = [
	{ label: "R1: Listed, here is the page", value: "R1" },
	{ label: "R2: How to claim the page", value: "R2" },
	{ label: "R3: What Update Night is", value: "R3" },
	{ label: "R4: Where we found the address", value: "R4" },
	{ label: "R5: How to apply to Builders", value: "R5" },
	{ label: "R6: How to post a job", value: "R6" },
] as const;

export const SUPPRESS_REASON_OPTIONS = [
	{ label: "Asked by hand", value: "manual" },
	{ label: "Asked not to be emailed", value: "opt-out" },
	{ label: "Legal request", value: "legal" },
] as const;

export const SEND_STATUS_TONE: Record<string, "bad" | "good" | "plain"> = {
	bounced: "bad",
	complained: "bad",
	delivered: "good",
	failed: "bad",
};
