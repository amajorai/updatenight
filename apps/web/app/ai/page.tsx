import { redirect } from "next/navigation";
import { getServerSession } from "@/src/lib/auth-server";

/** Where the chat opens: the agent popup on the home page. */
const AGENT_OPEN_PATH = "/?agent=open";

/**
 * The old full-page chat. The chat now lives in the agent popup, so links to
 * /ai open the popup, and signed-out visitors sign in first and land there.
 */
export default async function AiPage() {
	const session = await getServerSession();
	if (!session) {
		redirect(`/login?redirect=${encodeURIComponent(AGENT_OPEN_PATH)}`);
	}
	redirect(AGENT_OPEN_PATH);
}
