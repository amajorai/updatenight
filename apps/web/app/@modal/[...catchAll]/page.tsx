// Catch-all that resets the @modal slot to empty on soft navigation to any
// route that isn't an intercepted entry page (e.g. clicking a brand link to
// /publishers/[slug]). Without this, Next.js retains the slot's previously
// active modal during client-side navigation and the dialog stays stuck open.
export default function ModalCatchAll() {
	return null;
}
