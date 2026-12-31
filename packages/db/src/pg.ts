import { env } from "@updatenight/env/server";
import { Pool } from "pg";

let pool: Pool | null = null;

/** Into how many lists the vector index sorts the entries. */
const VECTOR_LISTS = 50;

export function connectPg(): Pool {
	if (!pool) {
		pool = new Pool({ connectionString: env.POSTGRES_URL });
	}
	return pool;
}

export async function bootstrapPg(): Promise<void> {
	const client = await connectPg().connect();
	try {
		await client.query("CREATE EXTENSION IF NOT EXISTS vector");
		await client.query(`
      CREATE TABLE IF NOT EXISTS entry_chunks (
        entry_id TEXT NOT NULL,
        chunk_index INT NOT NULL,
        kind TEXT NOT NULL,
        chunk_vec vector(768) NOT NULL,
        model TEXT NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (entry_id, chunk_index)
      )
    `);
		await client.query(`
      CREATE INDEX IF NOT EXISTS entry_chunks_vec_idx
        ON entry_chunks USING ivfflat (chunk_vec vector_cosine_ops)
        WITH (lists = ${VECTOR_LISTS})
    `);
		await client.query(`
      CREATE TABLE IF NOT EXISTS query_embedding_cache (
        cache_key TEXT PRIMARY KEY,
        query TEXT NOT NULL,
        embedding vector(768),
        model TEXT NOT NULL,
        hit_count INT DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        last_used_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
	} finally {
		client.release();
	}
}

export async function upsertChunks(params: {
	entryId: string;
	kind: string;
	vecs: number[][];
	model: string;
}): Promise<void> {
	const { entryId, kind, vecs, model } = params;
	const client = await connectPg().connect();
	try {
		await client.query("BEGIN");
		await client.query("DELETE FROM entry_chunks WHERE entry_id = $1", [
			entryId,
		]);
		for (let i = 0; i < vecs.length; i++) {
			await client.query(
				`INSERT INTO entry_chunks (entry_id, chunk_index, kind, chunk_vec, model)
         VALUES ($1, $2, $3, $4, $5)`,
				[entryId, i, kind, JSON.stringify(vecs[i]), model]
			);
		}
		await client.query("COMMIT");
	} catch (err) {
		await client.query("ROLLBACK");
		throw err;
	} finally {
		client.release();
	}
}

/** Takes entries out of the search index: all vectors of every model. */
export async function deleteEntryChunks(
	entryIds: readonly string[]
): Promise<void> {
	if (entryIds.length === 0) {
		return;
	}
	await connectPg().query(
		"DELETE FROM entry_chunks WHERE entry_id = ANY($1::text[])",
		[entryIds]
	);
}

/** @deprecated Use upsertChunks instead */
export async function upsertEmbedding(params: {
	entryId: string;
	kind: string;
	descriptionVec: number[];
	installVec?: number[];
	model: string;
}): Promise<void> {
	await upsertChunks({
		entryId: params.entryId,
		kind: params.kind,
		vecs: params.installVec
			? [params.descriptionVec, params.installVec]
			: [params.descriptionVec],
		model: params.model,
	});
}

export async function getCachedQueryEmbedding(
	cacheKey: string
): Promise<number[] | null> {
	const result = await connectPg().query(
		`UPDATE query_embedding_cache
     SET hit_count = hit_count + 1, last_used_at = NOW()
     WHERE cache_key = $1
     RETURNING embedding`,
		[cacheKey]
	);
	if (result.rows.length === 0) {
		return null;
	}
	const raw = result.rows[0].embedding as string;
	return JSON.parse(raw) as number[];
}

export async function setCachedQueryEmbedding(
	cacheKey: string,
	query: string,
	vec: number[],
	model: string
): Promise<void> {
	await connectPg().query(
		`INSERT INTO query_embedding_cache (cache_key, query, embedding, model)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (cache_key) DO NOTHING`,
		[cacheKey, query, JSON.stringify(vec), model]
	);
}

/**
 * True when the vector store holds at least one entry vector of the model.
 * Without any, a semantic search can only come back empty. Vectors of another
 * model do not count: two models do not share one vector space.
 */
export async function hasEntryVectors(
	model: string = env.EMBEDDING_MODEL
): Promise<boolean> {
	const result = await connectPg().query(
		"SELECT 1 FROM entry_chunks WHERE model = $1 LIMIT 1",
		[model]
	);
	return result.rows.length > 0;
}

/** Ids of the entries that have vectors of the model. */
export async function embeddedEntryIds(
	model: string = env.EMBEDDING_MODEL
): Promise<Set<string>> {
	const result = await connectPg().query(
		"SELECT DISTINCT entry_id FROM entry_chunks WHERE model = $1",
		[model]
	);
	return new Set(result.rows.map((row: { entry_id: string }) => row.entry_id));
}

/**
 * Runs a search over all lists of the vector index. By default Postgres looks
 * into one list only. The index is made on an empty table, so its lists say
 * little about the entries in them, and most good matches would be missed.
 */
async function queryAllLists(
	sql: string,
	values: unknown[]
): Promise<Record<string, unknown>[]> {
	const client = await connectPg().connect();
	let broken: Error | undefined;
	try {
		await client.query("BEGIN");
		await client.query(`SET LOCAL ivfflat.probes = ${VECTOR_LISTS}`);
		const result = await client.query(sql, values);
		await client.query("COMMIT");
		return result.rows;
	} catch (error) {
		await client.query("ROLLBACK").catch((failure: Error) => {
			broken = failure;
		});
		throw error;
	} finally {
		// A connection that can not even roll back is not used again.
		client.release(broken);
	}
}

export async function searchByVector(params: {
	vec: number[];
	kind?: string;
	limit?: number;
	/** Only vectors of this model are compared. Default: the configured one. */
	model?: string;
}): Promise<Array<{ entryId: string; kind: string; score: number }>> {
	const { vec, kind, limit = 24, model = env.EMBEDDING_MODEL } = params;
	// The nearest chunks first, then the best score of each entry.
	const overFetch = limit * 5;
	const sql = kind
		? `WITH top_chunks AS (
         SELECT entry_id, kind, 1 - (chunk_vec <=> $1::vector) AS score
         FROM entry_chunks
         WHERE model = $2 AND kind = $3
         ORDER BY chunk_vec <=> $1::vector
         LIMIT $4
       )
       SELECT entry_id, kind, MAX(score) AS score
       FROM top_chunks
       GROUP BY entry_id, kind
       ORDER BY score DESC
       LIMIT $5`
		: `WITH top_chunks AS (
         SELECT entry_id, kind, 1 - (chunk_vec <=> $1::vector) AS score
         FROM entry_chunks
         WHERE model = $2
         ORDER BY chunk_vec <=> $1::vector
         LIMIT $3
       )
       SELECT entry_id, kind, MAX(score) AS score
       FROM top_chunks
       GROUP BY entry_id, kind
       ORDER BY score DESC
       LIMIT $4`;
	const queryParams = kind
		? [JSON.stringify(vec), model, kind, overFetch, limit]
		: [JSON.stringify(vec), model, overFetch, limit];
	const rows = await queryAllLists(sql, queryParams);
	return rows.map((row) => ({
		entryId: String(row.entry_id),
		kind: String(row.kind),
		score: Number(row.score),
	}));
}
