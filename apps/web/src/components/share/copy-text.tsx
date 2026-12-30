import { toast } from "sonner";

const REFUSED = "copy-refused";
/** Time to select the text by hand; the pointer on the message stops the clock. */
const REFUSED_MS = 15_000;

/**
 * Copies text and says whether it worked. When the browser refuses, a message
 * says so and holds the whole text, which one press selects.
 */
export async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
	} catch {
		toast.error("Could not copy. Select this text and copy it yourself.", {
			description: (
				<span className="mt-1 block max-h-28 select-all overflow-y-auto whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
					{text}
				</span>
			),
			duration: REFUSED_MS,
			id: REFUSED,
		});
		return false;
	}
	// A second try that works takes the message of the first away.
	toast.dismiss(REFUSED);
	return true;
}
