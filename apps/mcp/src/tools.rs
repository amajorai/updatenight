use rmcp::schemars;
use serde::Deserialize;
use serde_json::Value;

mod responses;
mod router;
mod validation;

const SEARCH_UI_HTML: &str = include_str!("ui/search.html");
const SEARCH_UI_URI: &str = "ui://updatenight/search";
const NEWS_PAGE_SIZE: u32 = 200;
const CATEGORY_LIST_MAX: u32 = 100;
const ENTRY_KINDS: &[&str] = &["tool", "skill", "mcp", "component-library", "component"];
const CATEGORIES: &[&str] = &[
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

impl UpdateNightMcp {
    fn api_url(
        &self,
        path_segments: &[&str],
        query: &[(&str, String)],
    ) -> Result<reqwest::Url, String> {
        let mut url = reqwest::Url::parse(&self.base)
            .map_err(|error| format!("Invalid Update Night API URL: {error}"))?;
        url.set_path("/");
        {
            let mut segments = url
                .path_segments_mut()
                .map_err(|_| "The Update Night API URL cannot contain path segments".to_string())?;
            segments.pop_if_empty();
            segments.push("api");
            for segment in path_segments {
                segments.push(segment);
            }
        }
        if !query.is_empty() {
            url.query_pairs_mut()
                .extend_pairs(query.iter().map(|(key, value)| (*key, value.as_str())));
        }
        Ok(url)
    }

    async fn get(&self, url: reqwest::Url) -> String {
        match self.client.get(url).bearer_auth(&self.token).send().await {
            Ok(response) => match response.error_for_status() {
                Ok(response) => response
                    .text()
                    .await
                    .unwrap_or_else(|error| error.to_string()),
                Err(error) => format!("Error: {error}"),
            },
            Err(error) => format!("Error: {error}"),
        }
    }

    async fn post(&self, url: reqwest::Url, body: Value) -> String {
        match self
            .client
            .post(url)
            .bearer_auth(&self.token)
            .json(&body)
            .send()
            .await
        {
            Ok(response) => match response.error_for_status() {
                Ok(response) => response
                    .text()
                    .await
                    .unwrap_or_else(|error| error.to_string()),
                Err(error) => format!("Error: {error}"),
            },
            Err(error) => format!("Error: {error}"),
        }
    }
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
pub struct ListNewsParams {
    pub days: Option<u32>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod security_tests;
