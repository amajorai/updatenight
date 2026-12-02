/** The visibility fields GitHub returns on every repository object. */
export interface RepoVisibility {
	private?: boolean;
	/** "public", "private" or "internal". */
	visibility?: string;
}

/**
 * Whether a repository is public. Fails closed: a repo without an explicit
 * `private: false` is treated as private. A token that can read the owner's
 * private stars makes GitHub return private and internal repos in the
 * starred list, and their names and descriptions must never reach the
 * model or the catalog.
 */
export function isPublicRepo(repo: RepoVisibility): boolean {
	if (repo.private !== false) {
		return false;
	}
	return repo.visibility === undefined || repo.visibility === "public";
}
