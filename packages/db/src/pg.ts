import { env } from "@updatenight/env/server";
import { Pool } from "pg";

let pool: Pool | null = null;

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
      CREATE TABLE IF NOT EXISTS entry_embeddings (
        entry_id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        description_vec vector(768),
        install_vec vector(768),
        model TEXT,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
		await client.query(`
      CREATE INDEX IF NOT EXISTS entry_embeddings_description_vec_idx
        ON entry_embeddings USING ivfflat (description_vec vector_cosine_ops)
        WITH (lists = 100)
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

export async function upsertEmbedding(params: {
	entryId: string;
	kind: string;
	descriptionVec: number[];
	installVec?: number[];
	model: string;
}): Promise<void> {
	const { entryId, kind, descriptionVec, installVec, model } = params;
	await connectPg().query(
		`INSERT INTO entry_embeddings (entry_id, kind, description_vec, install_vec, model, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (entry_id) DO UPDATE SET
       kind = EXCLUDED.kind,
       description_vec = EXCLUDED.description_vec,
       install_vec = EXCLUDED.install_vec,
       model = EXCLUDED.model,
       updated_at = NOW()`,
		[
			entryId,
			kind,
			JSON.stringify(descriptionVec),
			installVec ? JSON.stringify(installVec) : null,
			model,
		]
	);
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

export async function searchByVector(params: {
	vec: number[];
	kind?: string;
	limit?: number;
}): Promise<Array<{ entryId: string; kind: string; score: number }>> {
	const { vec, kind, limit = 24 } = params;
	const query = kind
		? `SELECT entry_id, kind, 1 - (description_vec <=> $1::vector) AS score
       FROM entry_embeddings WHERE kind = $2
       ORDER BY description_vec <=> $1::vector
       LIMIT $3`
		: `SELECT entry_id, kind, 1 - (description_vec <=> $1::vector) AS score
       FROM entry_embeddings
       ORDER BY description_vec <=> $1::vector
       LIMIT $2`;
	const params2 = kind
		? [JSON.stringify(vec), kind, limit]
		: [JSON.stringify(vec), limit];
	const result = await connectPg().query(query, params2);
	return result.rows.map((row) => ({
		entryId: row.entry_id,
		kind: row.kind,
		score: Number(row.score),
	}));
}
