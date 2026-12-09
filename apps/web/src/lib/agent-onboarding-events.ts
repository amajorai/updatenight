// Lets any client component (the rail, the home column, the Browse sheet)
// open the "Onboard your agent" dialog that the header owns.
export const OPEN_AGENT_ONBOARDING_EVENT = "updatenight:open-agent-onboarding";

export function openAgentOnboarding(): void {
	if (typeof window !== "undefined") {
		window.dispatchEvent(new Event(OPEN_AGENT_ONBOARDING_EVENT));
	}
}
