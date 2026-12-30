// This slot matches every address but the home page, and a slot without a
// loading state holds up the whole page change: the old page stayed on screen
// until the server had answered, and no page's own loading.tsx ever showed.
// The slot is empty, so its loading state is too.
export default function ModalLoading() {
	return null;
}
