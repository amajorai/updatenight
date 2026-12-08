// A reader list in memory for the import tests: the rules and the counts of
// a run are checked without a database. Tests only.
import type {
	SubscriberSource,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import type { ImportedSubscriberDoc } from "./import-rows.ts";
import type { ImportStore } from "./import-store.ts";

/** A reader of the list in memory: an imported row, or one put there. */
export interface MemoryReader {
	email: string;
	id: string;
	importConfirmQueuedAt?: Date;
	source: SubscriberSource;
	status: SubscriberStatus;
}

export interface MemoryImportStore extends ImportStore {
	readers: MemoryReader[];
	/** The rows the import wrote, as it wrote them. */
	written: ImportedSubscriberDoc[];
}

/** A list that holds `readers` and takes every write. */
export function memoryImportStore(
	readers: readonly Omit<MemoryReader, "id">[] = []
): MemoryImportStore {
	const store: MemoryImportStore = {
		readers: readers.map((reader, index) => ({ ...reader, id: `r${index}` })),
		written: [],
		knownReaders(emails) {
			return Promise.resolve(
				new Map(
					store.readers
						.filter((reader) => emails.includes(reader.email))
						.map((reader) => [reader.email, reader])
				)
			);
		},
		insertNew(docs) {
			const indexes = new Set<number>();
			for (const [index, doc] of docs.entries()) {
				store.written.push(doc);
				store.readers.push({ ...doc, id: `w${store.readers.length}` });
				indexes.add(index);
			}
			return Promise.resolve({ failed: false, indexes });
		},
		unsubscribeLeft(ids) {
			for (const reader of store.readers) {
				if (ids.includes(reader.id)) {
					reader.status = "unsubscribed";
				}
			}
			return Promise.resolve();
		},
	};
	return store;
}
