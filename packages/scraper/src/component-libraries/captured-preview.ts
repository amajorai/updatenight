/** Captured previews live under this path in the image bucket. */
export const COMPONENT_CAPTURE_PATH = "/component-captures/";

/** True for a photo of the component's live demo taken by the capture job. */
export function isCapturedPreview(preview: unknown): boolean {
	const url = (preview as { url?: unknown } | undefined)?.url;
	return typeof url === "string" && url.includes(COMPONENT_CAPTURE_PATH);
}
