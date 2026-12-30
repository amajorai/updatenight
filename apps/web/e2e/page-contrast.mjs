// How well a page can be read: the drawn colour of its text and its charts
// against all that is painted behind them.

import assert from "node:assert/strict";

/** The least contrast of WCAG AA for small text. */
const TEXT = 4.5;

/**
 * Runs in the page: the contrast of these elements with all that is painted
 * behind them. With `texts`, of every small text inside them; with `grey`,
 * only of the text and the placeholders that let the ground shine through
 * (text-foreground/60), and not of dots between words.
 */
export function read(roots, { grey, property, texts }) {
	const context = document.createElement("canvas").getContext("2d", {
		willReadFrequently: true,
	});
	const paint = (color) => {
		context.fillStyle = color;
		context.fillRect(0, 0, 1, 1);
		return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
	};
	const light = (parts) => {
		const [red, green, blue] = parts
			.map((part) => part / 255)
			.map((part) =>
				part <= 0.040_45 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
			);
		return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
	};
	const isText = (node) =>
		[...node.childNodes].some(
			(child) => child.nodeType === Node.TEXT_NODE && child.data.trim()
		) && Number.parseFloat(getComputedStyle(node).fontSize) < 24;
	// Words for a screen reader alone are in a box of one pixel.
	const isSeen = (node) =>
		[...node.getClientRects()].some((box) => box.width > 1 && box.height > 1);
	// The class that gives the text its colour, on it or on a box around it.
	const isGrey = (node) => {
		const { color } = getComputedStyle(node);
		let at = node;
		while (
			at.parentElement &&
			getComputedStyle(at.parentElement).color === color
		) {
			at = at.parentElement;
		}
		const names = at.getAttribute("class") ?? "";
		return names.includes("text-foreground/") && !node.closest("[aria-hidden]");
	};
	const isHint = (node) => node.matches(":placeholder-shown");
	const wanted = (node) =>
		isSeen(node) &&
		(grey ? isHint(node) || (isText(node) && isGrey(node)) : isText(node));
	const nodes = texts
		? roots
				.flatMap((root) => [root, ...root.querySelectorAll("*")])
				.filter(wanted)
		: roots;
	return nodes.map((node) => {
		const behind = [];
		for (let at = node; at; at = at.parentElement) {
			behind.unshift(getComputedStyle(at).backgroundColor);
		}
		if (property === "backgroundColor") {
			behind.pop();
		}
		const ink = node instanceof SVGElement ? "fill" : "color";
		const ground = light(["#fff", ...behind].map(paint).at(-1));
		const style = getComputedStyle(node, isHint(node) ? "::placeholder" : null);
		const color = paint(style[property ?? ink]);
		const { bottom, left } = node.getBoundingClientRect();
		const [low, high] = [ground, light(color)].sort((a, b) => a - b);
		return {
			bottom,
			color: `#${color.map((part) => part.toString(16).padStart(2, "0")).join("")}`,
			contrast: (high + 0.05) / (low + 0.05),
			left,
			text: (node.placeholder || node.textContent).trim().slice(0, 40),
		};
	});
}

export const least = (found) => Math.min(...found.map((one) => one.contrast));

/** Every small text inside `place` is clear, or every grey one. */
export async function checkTexts({ grey = false, name, place, view }) {
	await place.first().waitFor();
	const found = await place.evaluateAll(read, { grey, texts: true });
	assert.ok(found.length > 0, `no small text in ${name}`);
	console.log(`${view.name} text of ${name}: ${least(found).toFixed(2)}`);
	assert.deepEqual(
		found
			.filter((one) => one.contrast < TEXT)
			.map((one) => `${one.contrast.toFixed(2)} ${one.text}`),
		[],
		`text of ${name} that is hard to read`
	);
}
