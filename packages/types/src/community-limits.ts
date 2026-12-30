/**
 * How much a member may type in the lists of the community forms. The API
 * refuses more (community-schemas.ts) and the forms say so before they send.
 */

/** The most tags on one project, post or event. */
export const COMMUNITY_MAX_TAGS = 8;

/** The most skills on one profile. */
export const COMMUNITY_MAX_SKILLS = 12;

/** The most characters in one tag or skill. */
export const COMMUNITY_TAG_LENGTH = 32;

/** The most characters in a link of a profile, project or event. */
export const COMMUNITY_LINK_LENGTH = 2048;
