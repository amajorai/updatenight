/** Where an emoji stands in the picker: its group, and its place in it. */
export interface GridPlace {
	group: number;
	index: number;
}

/** One row down in the same column, on into the next group. */
function below(
	counts: readonly number[],
	at: GridPlace,
	columns: number
): GridPlace {
	const { group, index } = at;
	const count = counts[group] ?? 0;
	if (index + columns < count) {
		return { group, index: index + columns };
	}
	// The last row is short: from the row above it, go to its end.
	const lastRow = Math.floor((count - 1) / columns);
	if (Math.floor(index / columns) < lastRow) {
		return { group, index: count - 1 };
	}
	const next = counts[group + 1];
	return next
		? { group: group + 1, index: Math.min(index % columns, next - 1) }
		: at;
}

/** One row up in the same column, on into the group before. */
function above(
	counts: readonly number[],
	at: GridPlace,
	columns: number
): GridPlace | null {
	const { group, index } = at;
	if (index >= columns) {
		return { group, index: index - columns };
	}
	const count = counts[group - 1];
	if (!count) {
		return null;
	}
	const rowStart = Math.floor((count - 1) / columns) * columns;
	return {
		group: group - 1,
		index: Math.min(rowStart + (index % columns), count - 1),
	};
}

/**
 * Where an arrow key, Home or End goes from `at`, in groups of `counts` emoji
 * laid out in rows of `columns`. Up and down keep the column and go on into
 * the next group. Null when the key leaves the grid at the top, and `at`
 * itself where there is nothing further.
 */
export function moveInGrid(
	counts: readonly number[],
	at: GridPlace,
	key: string,
	columns: number
): GridPlace | null | undefined {
	const { group, index } = at;
	const count = counts[group] ?? 0;
	const column = index % columns;
	switch (key) {
		case "ArrowLeft":
			if (index > 0) {
				return { group, index: index - 1 };
			}
			return group > 0
				? { group: group - 1, index: (counts[group - 1] ?? 1) - 1 }
				: at;
		case "ArrowRight":
			if (index + 1 < count) {
				return { group, index: index + 1 };
			}
			return group + 1 < counts.length ? { group: group + 1, index: 0 } : at;
		case "ArrowDown":
			return below(counts, at, columns);
		case "ArrowUp":
			return above(counts, at, columns);
		case "Home":
			return { group, index: index - column };
		case "End":
			return {
				group,
				index: Math.min(index - column + columns, count) - 1,
			};
		default:
			return;
	}
}
