/**
 * Fills GTM's templates from a target's own data. Any fill-in that is
 * empty means the email is skipped, never sent with a gap; an optional
 * `[if name]` part is dropped whole when its fill-in is empty. Every
 * filled-in email then passes the template rules or is skipped.
 */
import { checkRendered } from "./render-check.ts";
import {
	type EmailTemplate,
	FIRST_TEMPLATES,
	FOLLOW_UP_TEMPLATES,
	FOOTER_TEMPLATE,
	REPLY_TEMPLATES,
	type ReplyId,
	WHY_LINES,
} from "./templates-data.ts";
import type { OutreachTargetData } from "./types.ts";

const OPTIONAL_RE = /( ?)\[if ([a-z0-9_]+)\] ?([^\n]*)/g;
const PLACEHOLDER_RE = /\{([a-z0-9_]+)\}/g;
const EXTRA_BLANK_LINES_RE = /\n{3,}/g;
const UNSAFE_VALUE_RE = /[\r\n{}[\]<>]/;
/** Numbers under 10 are not quoted (TARGETING section 8). */
export const MIN_QUOTED_VIEWS = 10;

export type FillIns = Record<string, string | null | undefined>;

export type Rendered =
	| { body: string; ok: true; subject: string; templateId: string }
	| { ok: false; reason: string; templateId: string };

function present(value: string | null | undefined): value is string {
	return typeof value === "string" && value.trim() !== "";
}

/** Fills one text. Returns the names that were empty or unsafe. */
export function fillText(
	text: string,
	values: FillIns
): { missing: string[]; text: string } {
	const missing = new Set<string>();
	const withOptional = text.replace(
		OPTIONAL_RE,
		(_match, lead: string, name: string, rest: string) =>
			present(values[name]) ? `${lead}${rest}` : ""
	);
	const filled = withOptional.replace(PLACEHOLDER_RE, (match, name: string) => {
		const value = values[name];
		if (!present(value) || UNSAFE_VALUE_RE.test(value)) {
			missing.add(name);
			return match;
		}
		return value.trim();
	});
	return {
		text: filled.replace(EXTRA_BLANK_LINES_RE, "\n\n"),
		missing: [...missing],
	};
}

export interface RenderContext {
	/** The public site origin, for example https://updatenight.com. */
	siteUrl: string;
}

/** The fill-ins a target's own data gives. */
export function targetFillIns(
	target: OutreachTargetData,
	context: RenderContext
): FillIns {
	const company = target.company ?? target.project;
	const views =
		target.views30d !== null && target.views30d >= MIN_QUOTED_VIEWS
			? String(target.views30d)
			: null;
	const values: FillIns = {
		...target.extra,
		greeting: target.greeting,
		project: target.project,
		company,
		found_via: target.foundVia,
		category: target.category,
		category_url: target.categoryUrl,
		listing_url: target.listingUrl,
		claim_url: target.listingUrl,
		views_30d: views,
		email_source_url: target.emailSourceUrl,
		home_url: context.siteUrl,
	};
	const why = fillText(WHY_LINES[target.contactPurpose], values);
	values.why_line = why.missing.length === 0 ? why.text : null;
	const footer = fillText(FOOTER_TEMPLATE, values);
	values.footer = footer.missing.length === 0 ? footer.text : null;
	return values;
}

function render(
	template: EmailTemplate,
	values: FillIns,
	subjectOverride: string | null
): Rendered {
	const templateId = template.id;
	const footer = values.footer;
	if (!present(footer)) {
		return { ok: false, templateId, reason: "missing why_line or footer" };
	}
	const body = fillText(template.body.replace("{footer}", footer), values);
	const subject = subjectOverride
		? { text: subjectOverride, missing: [] }
		: fillText(template.subject, values);
	const missing = [...body.missing, ...subject.missing];
	if (missing.length > 0) {
		return { ok: false, templateId, reason: `missing ${missing.join(", ")}` };
	}
	const text = body.text;
	const problems = checkRendered({
		body: text,
		footer,
		kind: template.kind,
		subject: subject.text,
	});
	if (problems.length > 0) {
		return { ok: false, templateId, reason: problems.join("; ") };
	}
	return { ok: true, templateId, subject: subject.text, body: text };
}

/** The first email to a target. */
export function renderFirst(
	target: OutreachTargetData,
	context: RenderContext
): Rendered {
	return render(
		FIRST_TEMPLATES[target.segment],
		targetFillIns(target, context),
		null
	);
}

/** The one follow-up to a target, with the first email's subject. */
export function renderFollowUp(
	target: OutreachTargetData,
	context: RenderContext
): Rendered {
	return render(
		FOLLOW_UP_TEMPLATES[target.segment],
		targetFillIns(target, context),
		null
	);
}

/** An approved reply in a thread. `subject` is the thread's reply subject. */
export function renderReply(
	replyId: ReplyId,
	target: OutreachTargetData,
	context: RenderContext,
	subject: string
): Rendered {
	return render(
		REPLY_TEMPLATES[replyId],
		targetFillIns(target, context),
		subject
	);
}
