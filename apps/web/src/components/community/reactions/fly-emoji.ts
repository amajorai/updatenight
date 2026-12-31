/** How long a picked emoji is on its way, and how high its arc goes. */
const FLIGHT_MS = 460;
const ARC = 34;

const middle = ({ height, left, top, width }: DOMRect) => ({
	x: left + width / 2,
	y: top + height / 2,
});

/**
 * Sends a picked emoji in a small arc from the tray down to the heart. Only
 * for the eye: it takes no taps, and it stays away where the person asked for
 * less motion.
 */
export function flyEmoji(emoji: string, from: Element, to: Element) {
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
		return;
	}
	const start = middle(from.getBoundingClientRect());
	const end = middle(to.getBoundingClientRect());
	const x = end.x - start.x;
	const y = end.y - start.y;
	const flyer = document.createElement("span");
	flyer.ariaHidden = "true";
	flyer.className =
		"pointer-events-none fixed z-[60] -translate-1/2 text-[22px] leading-none";
	flyer.style.left = `${start.x}px`;
	flyer.style.top = `${start.y}px`;
	flyer.textContent = emoji;
	document.body.append(flyer);
	flyer
		.animate(
			[
				{ transform: "scale(1.25)" },
				{
					offset: 0.45,
					transform: `translate(${x * 0.45}px, ${Math.min(0, y) - ARC}px) scale(1.1)`,
				},
				{
					opacity: 0,
					transform: `translate(${x}px, ${y}px) scale(0.45)`,
				},
			],
			{ duration: FLIGHT_MS, easing: "cubic-bezier(0.4, 0, 0.6, 1)" }
		)
		.finished.catch(() => undefined)
		.finally(() => flyer.remove());
}
