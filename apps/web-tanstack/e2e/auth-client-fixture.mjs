import { useEffect, useState } from "react";

const userByToken = {
	admin: { id: "e2e-admin", name: "E2E Admin", username: "e2e_admin", email: "admin@example.test", role: "admin", image: null },
	member: { id: "e2e-user", name: "E2E Member", username: "e2e_member", email: "member@example.test", role: "user", image: null },
	"new-user": { id: "e2e-new-user", name: "E2E New User", username: "new_member", email: "new.member@example.test", role: "user", image: null },
};

const ORGANIZATIONS_KEY = "un_e2e_organizations";
const ACTIVE_ORGANIZATION_KEY = "un_e2e_active_organization";
const CLIENT_EVENTS_KEY = "un_e2e_events";

function tokenFromCookie() {
	if (typeof document === "undefined") return null;
	return document.cookie
		.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith("un_e2e_session="))
		?.slice("un_e2e_session=".length) ?? null;
}

function currentSession() {
	const token = tokenFromCookie();
	const user = token ? userByToken[token] : null;
	return user ? { user, session: { id: `session-${user.id}`, impersonatedBy: null } } : null;
}

function recordClientEvent(event) {
	if (typeof localStorage === "undefined") return;
	const events = JSON.parse(localStorage.getItem(CLIENT_EVENTS_KEY) ?? "[]");
	events.push(event);
	localStorage.setItem(CLIENT_EVENTS_KEY, JSON.stringify(events));
}

function setSession(token) {
	if (typeof document !== "undefined") {
		document.cookie = `un_e2e_session=${token}; Path=/; SameSite=Lax`;
	}
}

function clearSession() {
	if (typeof document !== "undefined") {
		document.cookie = "un_e2e_session=; Path=/; Max-Age=0; SameSite=Lax";
	}
}

function readOrganizations() {
	if (typeof localStorage === "undefined") return [];
	return JSON.parse(localStorage.getItem(ORGANIZATIONS_KEY) ?? "[]");
}

function writeOrganizations(organizations) {
	localStorage.setItem(ORGANIZATIONS_KEY, JSON.stringify(organizations));
}

function notifyOrganizationChange() {
	if (typeof window !== "undefined") window.dispatchEvent(new Event("un_e2e_org_change"));
}

function activeOrganization() {
	if (typeof localStorage === "undefined") return null;
	const id = localStorage.getItem(ACTIVE_ORGANIZATION_KEY);
	return readOrganizations().find((organization) => organization.id === id) ?? null;
}

function useActiveOrganization() {
	const [data, setData] = useState(null);
	useEffect(() => {
		const update = () => setData(activeOrganization());
		update();
		window.addEventListener("un_e2e_org_change", update);
		return () => window.removeEventListener("un_e2e_org_change", update);
	}, []);
	return { data, isPending: false };
}

function useSession() {
	const [sessionState, setSessionState] = useState({ data: null, isPending: true });
	useEffect(() => {
		setSessionState({ data: currentSession(), isPending: false });
	}, []);
	return {
		...sessionState,
		refetch: async () => {
			const data = currentSession();
			setSessionState({ data, isPending: false });
			return { data };
		},
	};
}

async function signInEmail(credentials, callbacks = {}) {
	if (credentials.email === "member@example.test" && credentials.password === "correct-password") {
		setSession("member");
		callbacks.onSuccess?.({ data: { user: userByToken.member } });
		return { data: { user: userByToken.member }, error: null };
	}

	const error = { error: { message: "Invalid email or password", statusText: "Unauthorized" } };
	callbacks.onError?.(error);
	return { data: null, error };
}

async function signUpEmail(credentials, callbacks = {}) {
	if (credentials.email !== "new.member@example.test") {
		const error = { error: { message: "Email is already in use", statusText: "Conflict" } };
		callbacks.onError?.(error);
		return { data: null, error };
	}

	setSession("new-user");
	callbacks.onSuccess?.({ data: { user: userByToken["new-user"] } });
	return { data: { user: userByToken["new-user"] }, error: null };
}

async function deviceLookup({ query }) {
	const userCode = String(query?.user_code ?? "");
	if (userCode !== "ABCD1234") return { error: { message: "Invalid or expired code" } };
	return { data: { userCode } };
}

deviceLookup.approve = async ({ userCode }) => {
	recordClientEvent({ type: "device-approved", userCode });
	return { data: { ok: true } };
};

deviceLookup.deny = async ({ userCode }) => {
	recordClientEvent({ type: "device-denied", userCode });
	return { data: { ok: true } };
};

const organization = {
	list: async () => ({ data: readOrganizations() }),
	create: async ({ name, slug }) => {
		const record = {
			id: `e2e-org-${slug}`,
			name,
			slug,
			logo: null,
			members: [
				{
					id: "e2e-org-member-owner",
					userId: currentSession()?.user.id ?? userByToken.member.id,
					role: "owner",
					user: currentSession()?.user ?? userByToken.member,
				},
			],
			invitations: [],
		};
		writeOrganizations([...readOrganizations(), record]);
		notifyOrganizationChange();
		return { data: record, error: null };
	},
	setActive: async ({ organizationId }) => {
		if (organizationId) localStorage.setItem(ACTIVE_ORGANIZATION_KEY, organizationId);
		else localStorage.removeItem(ACTIVE_ORGANIZATION_KEY);
		notifyOrganizationChange();
		return { data: organizationId ? activeOrganization() : null, error: null };
	},
	getFullOrganization: async ({ query }) => ({
		data: readOrganizations().find((item) => item.slug === query.organizationSlug) ?? null,
		error: null,
	}),
	update: async ({ organizationId, data }) => {
		const organizations = readOrganizations().map((item) =>
			item.id === organizationId ? { ...item, ...data } : item,
		);
		writeOrganizations(organizations);
		notifyOrganizationChange();
		return { error: null };
	},
	delete: async ({ organizationId }) => {
		writeOrganizations(readOrganizations().filter((item) => item.id !== organizationId));
		return { error: null };
	},
	updateMemberRole: async () => ({ error: null }),
	leave: async () => ({ error: null }),
	removeMember: async () => ({ error: null }),
	inviteMember: async ({ email, role }) => ({ data: { id: `invite-${email}`, email, role, status: "pending", expiresAt: new Date(Date.now() + 86_400_000) }, error: null }),
	cancelInvitation: async () => ({ error: null }),
};

export const authClient = {
	useSession,
	useActiveOrganization,
	getSession: async () => ({ data: currentSession() ?? { user: userByToken.admin } }),
	signOut: async ({ fetchOptions } = {}) => {
		clearSession();
		fetchOptions?.onSuccess?.();
		return { data: null, error: null };
	},
	signIn: { email: signInEmail },
	signUp: { email: signUpEmail },
	device: deviceLookup,
	admin: {
		impersonateUser: async ({ userId }) => {
			setSession(userId === "e2e-user" ? "member" : "new-user");
			return { data: { ok: true } };
		},
		stopImpersonating: async () => {
			setSession("admin");
			return { data: { ok: true } };
		},
	},
	organization,
};
