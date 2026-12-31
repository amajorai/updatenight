/** The web links an admin pasted, as addresses that can be opened. */

const LINK = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
/** Signs that end a sentence or close a quote after a link. */
const AFTER_LINK = new Set(".,;:!?'*…。，、；：！？”’»」』）");

function count(text: string, sign: string): number {
	return text.split(sign).length - 1;
}

/**
 * A link without the signs of the sentence around it. A closing bracket goes
 * only when the link has no opening one for it: "/wiki/Mercury_(planet)" is
 * the whole address, "(see https://a.example)" is not.
 */
function withoutTail(link: string): string {
	let extraBrackets = count(link, ")") - count(link, "(");
	let end = link.length;
	while (end > 0) {
		const last = link.charAt(end - 1);
		if (last === ")" && extraBrackets > 0) {
			extraBrackets--;
		} else if (!AFTER_LINK.has(last)) {
			break;
		}
		end--;
	}
	return link.slice(0, end);
}

/** Each web link of `text` once, in the order of the text. */
export function linksInText(text: string): string[] {
	const links = (text.match(LINK) ?? []).map(withoutTail);
	return [...new Set(links)].filter((link) => URL.canParse(link));
}
