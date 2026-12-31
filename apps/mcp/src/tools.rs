use rmcp::schemars;
use serde::Deserialize;

mod client;
mod responses;
mod router;
mod validation;

const SEARCH_UI_HTML: &str = include_str!("ui/search.html");
const SEARCH_UI_URI: &str = "ui://updatenight/search";
const NEWS_PAGE_SIZE: u32 = 200;
const USAGE_RANKS: &[&str] = &["tokens", "spend"];
const USAGE_PERIODS: &[&str] = &["day", "week", "all"];
const CATEGORY_LIST_MAX: u32 = 100;
const ENTRY_KINDS: &[&str] = &["tool", "skill", "mcp", "component-library", "component"];
/// The slugs of CATALOG_CATEGORIES in packages/types/src/taxonomy.ts.
const CATEGORIES: &[&str] = &[
    "llms-and-models",
    "ai-agents",
    "coding-assistants",
    "agent-skills",
    "mcp",
    "rag-and-search",
    "machine-learning",
    "developer-tools",
    "ui-components",
    "design",
    "frontend",
    "backend",
    "databases",
    "devops-and-cloud",
    "security",
    "data-and-analytics",
    "mobile",
    "mobile-apps",
    "desktop-and-os",
    "game-dev",
    "audio-and-voice",
    "image-and-video",
    "productivity",
    "automation",
    "hardware-and-iot",
    "ar-and-vr",
    "web3",
    "learning",
];
/// The slugs this server took before. The API still finds their category.
const OLD_CATEGORIES: &[&str] = &[
    "agent-framework",
    "typescript",
    "python",
    "llm",
    "embedding",
    "vector-db",
    "rag",
    "mcp-server",
    "cli",
    "sdk",
    "ui",
    "testing",
    "observability",
    "deployment",
    "fine-tuning",
    "data",
    "multimodal",
    "voice",
    "code-gen",
    "search",
];

#[derive(Clone)]
pub struct UpdateNightMcp {
    pub client: reqwest::Client,
    pub token: String,
    pub base: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SearchParams {
    pub q: String,
    pub kind: Option<String>,
    pub category: Option<String>,
    pub pricing: Option<String>,
    pub component_library_slug: Option<String>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct GetEntryParams {
    pub kind: String,
    pub slug: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct GetEntryFilesParams {
    pub kind: String,
    pub slug: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ListByCategoryParams {
    pub kind: String,
    pub category: String,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UsageLeaderboardParams {
    /// "tokens" (default) or "spend".
    pub rank: Option<String>,
    /// "day" (today, UTC), "week" (default, the last 7 days) or "all".
    pub period: Option<String>,
    /// Rows to return, 1 to 100 (default 25).
    pub limit: Option<u32>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UserUsageParams {
    /// The profile handle, as in updatenight.com/people/<handle>.
    pub handle: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ListNewsParams {
    pub days: Option<u32>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod security_tests;
