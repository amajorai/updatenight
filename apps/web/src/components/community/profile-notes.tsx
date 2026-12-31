import { PROFILE_EDITOR } from "@/src/lib/person-page";
import { RailNote } from "./rail-note";

/** Beside the challenges: the form to host one, once you can use it. */
export function HostNote({
	needsProfile,
}: {
	/** For a visitor and for a member without a public profile. */
	needsProfile: boolean;
}) {
	return (
		<RailNote
			href={needsProfile ? "/portfolio" : "/events?host=true"}
			linkLabel={needsProfile ? "Set up a public profile" : "Host a challenge"}
			title="Hosting something?"
		>
			Post a challenge, hackathon or meetup here.
		</RailNote>
	);
}

/** Beside the people: how to be found among them. */
export function OpenToWorkNote({
	needsProfile,
}: {
	/** For a visitor and for a member without a public profile. */
	needsProfile: boolean;
}) {
	return (
		<RailNote
			href={needsProfile ? "/portfolio" : PROFILE_EDITOR}
			linkLabel={
				needsProfile ? "Create your public profile" : "Edit your profile"
			}
			title="Open to work?"
		>
			Add your skills and say you are available.
		</RailNote>
	);
}
