const state = globalThis.__UPDATENIGHT_E2E_STATE__;

export async function processEntryById(id) {
	const entry = state.entries.find((candidate) => candidate._id === id);
	if (!entry) return { ok: false, error: "Entry not found" };
	entry.aiProcessed = true;
	return { ok: true };
}
