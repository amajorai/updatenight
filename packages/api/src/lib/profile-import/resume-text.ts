import type { ProfileImportResult } from "@updatenight/types/profile-import";
import {
	FIELD_LIMITS,
	fieldsFrom,
	plainText,
	shortList,
	webAddress,
} from "./suggestions.ts";

/**
 * Finds profile fields in the text of a resume with plain rules, no AI. It
 * only suggests what it is fairly sure of. Email addresses and phone numbers
 * are taken out first, so they never reach a suggestion.
 */

const SOURCE = "Resume";
const MAX_LINES = 1500;
const MAX_LINE_LENGTH = 400;
/** Lines at the top that hold the name, the role and the place. */
const HEADER_LINES = 12;
const MAX_WEBSITES = 3;

const LINE_BREAK = /\r\n?|\n|\f/;
const EMAIL = /[^\s@|,;:<>()]{1,64}@[^\s@|,;<>()]{1,200}/g;
const PHONE = /\+?\(?\d[\d ().-]{6,20}\d/g;
const YEARS = /^\(?(?:19|20)\d\d\D+(?:19|20)\d\d$/;
const NOT_DIGIT = /\D/g;
const LINK =
	/\bhttps?:\/\/[^\s<>()|,;"']{4,300}|\b(?:www\.|github\.com\/|gitlab\.com\/|linkedin\.com\/in\/)[^\s<>()|,;"']{2,300}/gi;
const LINK_END = /[.:]+$/;
/** An address inside a link; a "/@name" page is fine. */
const LINK_WITH_EMAIL = /[^/]@|%40/i;
const DOMAIN = /\b[a-z\d-]+\.[a-z]{2,}\b/i;
const SOCIAL = /(?:^|\.)(?:linkedin|github|gitlab|twitter|x|facebook)\.com$/;

const SEPARATORS = /\s*[|•·●▪]\s*|\s{2,}|\t/;
const NAME = /^[\p{Lu}][\p{L}'’.-]*(?: [\p{L}][\p{L}'’.-]*){1,4}$/u;
const NOT_NAME = /\b(?:resume|résumé|curriculum|vitae|cv|profile|page)\b/i;
const ROLE =
	/\b(?:engineer|developer|designer|programmer|architect|scientist|researcher|analyst|manager|lead|founder|co-founder|consultant|director|writer|marketer|student|administrator|specialist|maker|cto|ceo|devops)\b/i;
const PLACE = /^\p{Lu}[\p{L} .'’-]{1,40}, \p{Lu}[\p{L} .'’-]{1,40}$/u;
const PLACE_LABEL = /^(?:location|address|based in)\s*:?\s+(.{2,80})$/i;
const CAPITALS_ONLY = /^[^\p{Ll}]+$/u;
const WORD = /\p{L}+/gu;

const ABOUT_HEADINGS = new Set([
	"about",
	"about me",
	"objective",
	"personal statement",
	"professional summary",
	"profile",
	"summary",
]);
const SKILL_HEADINGS = new Set([
	"core skills",
	"key skills",
	"skills",
	"skills and tools",
	"skills & tools",
	"technical skills",
	"technologies",
	"tools and technologies",
]);
const OTHER_HEADINGS = new Set([
	"awards",
	"certifications",
	"contact",
	"education",
	"employment",
	"employment history",
	"experience",
	"hobbies",
	"honors",
	"interests",
	"languages",
	"links",
	"open source",
	"professional experience",
	"projects",
	"publications",
	"references",
	"selected projects",
	"side projects",
	"volunteering",
	"work experience",
	"work history",
]);
/** "Languages:" in front of a row of skills. */
const SKILL_GROUP = /^[\p{L} &/]{2,30}:\s*/u;
const SKILL_BREAK = /[,;|•·●▪\t]| {2,}/;
const SKILL_MARK = /^[-*–]\s+/;
const SENTENCE_END = /[.!?]$/;

function withoutContacts(line: string): string {
	return line.replace(EMAIL, " ").replace(PHONE, (found) => {
		const digits = found.replace(NOT_DIGIT, "").length;
		return digits >= 8 && !YEARS.test(found) ? " " : found;
	});
}

function headingOf(line: string): string {
	const heading = line.endsWith(":") ? line.slice(0, -1).trimEnd() : line;
	return heading.toLowerCase();
}

function isHeading(line: string): boolean {
	const heading = headingOf(line);
	return (
		ABOUT_HEADINGS.has(heading) ||
		SKILL_HEADINGS.has(heading) ||
		OTHER_HEADINGS.has(heading)
	);
}

/** The lines under the first of these headings, up to the next heading. */
function section(lines: string[], headings: Set<string>): string[] {
	const start = lines.findIndex((line) => headings.has(headingOf(line)));
	if (start === -1) {
		return [];
	}
	const rest = lines.slice(start + 1);
	const end = rest.findIndex(isHeading);
	return end === -1 ? rest : rest.slice(0, end);
}

/** ADA LOVELACE as Ada Lovelace; a name in mixed case stays as written. */
function nameCase(name: string): string {
	return CAPITALS_ONLY.test(name)
		? name.replace(WORD, (word) => word.charAt(0) + word.slice(1).toLowerCase())
		: name;
}

function headerOf(lines: string[]) {
	const top = lines.slice(0, HEADER_LINES);
	const end = top.findIndex(isHeading);
	const parts = (end === -1 ? top : top.slice(0, end)).flatMap((line) =>
		line.split(SEPARATORS).filter(Boolean)
	);
	const name = parts
		.slice(0, 4)
		.find(
			(part) => NAME.test(part) && !NOT_NAME.test(part) && !ROLE.test(part)
		);
	const headline = parts.find(
		(part) =>
			part !== name &&
			part.length <= FIELD_LIMITS.headline &&
			ROLE.test(part) &&
			!SENTENCE_END.test(part) &&
			!DOMAIN.test(part)
	);
	const place =
		parts.map((part) => part.match(PLACE_LABEL)?.[1]).find(Boolean) ??
		parts.find((part) => part !== name && PLACE.test(part) && !ROLE.test(part));
	return { headline, name: name ? nameCase(name) : undefined, place };
}

function skillsOf(lines: string[]): string[] {
	return shortList(
		lines.flatMap((line) =>
			line
				.replace(SKILL_MARK, "")
				.replace(SKILL_GROUP, "")
				.split(SKILL_BREAK)
				.map((skill) => skill.trim().replace(SENTENCE_END, ""))
		),
		"skills"
	);
}

/** The person's own site first, then their pages on known sites. */
function websitesOf(lines: string[]): string[] {
	const found = new Set<string>();
	for (const match of lines.join("\n").matchAll(LINK)) {
		const address = webAddress(match[0].replace(LINK_END, ""));
		if (address && !LINK_WITH_EMAIL.test(address)) {
			found.add(address);
		}
	}
	const isSocial = (address: string) => SOCIAL.test(new URL(address).hostname);
	return [...found]
		.sort((a, b) => Number(isSocial(a)) - Number(isSocial(b)))
		.slice(0, MAX_WEBSITES);
}

export function resumeSuggestions(text: string): ProfileImportResult {
	const written = text
		.split(LINE_BREAK)
		.slice(0, MAX_LINES)
		.map((line) => line.slice(0, MAX_LINE_LENGTH));
	const lines = written
		.map((line) => withoutContacts(line).trim())
		.filter(Boolean);
	const { headline, name, place } = headerOf(lines);
	return {
		fields: [
			...fieldsFrom(SOURCE, {
				displayName: name,
				headline,
				bio: plainText(
					section(lines, ABOUT_HEADINGS).join(" "),
					FIELD_LIMITS.bio
				),
				location: place,
				skills: skillsOf(section(lines, SKILL_HEADINGS)).join(", "),
			}),
			...websitesOf(written).flatMap((websiteUrl) =>
				fieldsFrom(SOURCE, { websiteUrl })
			),
		],
		projects: [],
	};
}
