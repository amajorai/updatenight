import type { MentionPerson, MentionSuggestions } from "@updatenight/types";
import { apiBase } from "@/src/lib/api-base";

/** Typing this long without a key asks for people. */
const WAIT_MS = 150;
/** Two questions are at least this far apart: at most two a second. */
const GAP_MS = 500;
const TIMEOUT_MS = 8000;
const KEEP_MS = 5 * 60_000;
const KEEP_MAX = 50;

export interface PeopleState {
	failed: boolean;
	loading: boolean;
	people: MentionPerson[];
	/** What the people were found for. */
	q: string | null;
}

export const NO_PEOPLE: PeopleState = {
	failed: false,
	loading: false,
	people: [],
	q: null,
};

type LoadPeople = (q: string, signal: AbortSignal) => Promise<MentionPerson[]>;

async function loadPeople(
	q: string,
	signal: AbortSignal
): Promise<MentionPerson[]> {
	const response = await fetch(
		`${apiBase()}/api/community/mentions?q=${encodeURIComponent(q)}`,
		{ credentials: "include", signal }
	);
	if (!response.ok) {
		throw new Error(`mentions answered ${response.status}`);
	}
	return ((await response.json()) as MentionSuggestions).people;
}

/** People already listed who still fit while the next answer is on its way. */
export function stillFits(person: MentionPerson, query: string): boolean {
	const words = query.toLowerCase();
	return (
		person.handle.toLowerCase().includes(words) ||
		person.displayName.toLowerCase().includes(words)
	);
}

/**
 * Asks for people while someone types: after a short rest, one question at a
 * time, never more than two a second, and never twice for the same letters.
 * An older question is dropped when a newer one comes.
 */
export function createPeopleSearch({
	gap = GAP_MS,
	load = loadPeople,
	onChange,
	timeout = TIMEOUT_MS,
	wait = WAIT_MS,
}: {
	gap?: number;
	load?: LoadPeople;
	onChange: (state: PeopleState) => void;
	timeout?: number;
	wait?: number;
}): { ask: (q: string | null) => void; stop: () => void } {
	const kept = new Map<string, { at: number; people: MentionPerson[] }>();
	let state = NO_PEOPLE;
	let lastAsked = Number.NEGATIVE_INFINITY;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let running: AbortController | null = null;

	const show = (next: PeopleState) => {
		if (next !== state) {
			state = next;
			onChange(next);
		}
	};

	const fresh = (q: string) => {
		const answer = kept.get(q);
		return answer && Date.now() - answer.at < KEEP_MS ? answer.people : null;
	};

	/** An answer that is known: nobody starts with "ab", so nor with "abc". */
	const known = (q: string) => {
		for (let length = 1; length < q.length; length += 1) {
			if (fresh(q.slice(0, length))?.length === 0) {
				return [];
			}
		}
		return fresh(q);
	};

	const keep = (q: string, people: MentionPerson[]) => {
		kept.delete(q);
		kept.set(q, { at: Date.now(), people });
		const [oldest] = kept.keys();
		if (kept.size > KEEP_MAX && oldest !== undefined) {
			kept.delete(oldest);
		}
	};

	const drop = () => {
		clearTimeout(timer);
		running?.abort();
		running = null;
	};

	const start = async (q: string) => {
		const mine = new AbortController();
		running = mine;
		lastAsked = Date.now();
		const late = setTimeout(() => mine.abort(), timeout);
		try {
			const people = await load(q, mine.signal);
			keep(q, people);
			if (running === mine) {
				show({ failed: false, loading: false, people, q });
			}
		} catch {
			if (running === mine) {
				show({ ...state, failed: true, loading: false });
			}
		} finally {
			clearTimeout(late);
			if (running === mine) {
				running = null;
			}
		}
	};

	return {
		ask(typed) {
			drop();
			if (typed === null) {
				show(NO_PEOPLE);
				return;
			}
			const q = typed.toLowerCase();
			const people = known(q);
			if (people) {
				show({ failed: false, loading: false, people, q });
				return;
			}
			show({ ...state, failed: false, loading: true });
			const rest = Math.max(wait, lastAsked + gap - Date.now());
			timer = setTimeout(() => start(q), rest);
		},
		stop: drop,
	};
}
