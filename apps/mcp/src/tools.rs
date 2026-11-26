use rmcp::{
    handler::server::{tool::ToolCallContext, wrapper::Parameters},
    model::{
        Annotated, Annotations, CallToolRequestParams, CallToolResult, Implementation,
        ListResourcesResult, ListToolsResult, Meta, PaginatedRequestParams, RawResource,
        ReadResourceRequestParams, ReadResourceResult, ResourceContents, ServerCapabilities,
        ServerInfo, Tool,
    },
    schemars,
    service::RequestContext,
    tool, tool_router, RoleServer, ServerHandler,
};
use serde::Deserialize;
use serde_json::Value;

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

fn search_ui_response(body: &str, query: &str) -> String {
    let Ok(mut value) = serde_json::from_str::<Value>(body) else {
        return body.to_string();
    };
    let Some(response) = value.as_object_mut() else {
        return body.to_string();
    };
    let Some(items) = response.get_mut("items").and_then(Value::as_array_mut) else {
        return body.to_string();
    };

    for item in items {
        let Some(entry) = item.as_object_mut() else {
            continue;
        };
        if !entry.contains_key("entryId") {
            if let Some(id) = entry.get("_id").cloned() {
                entry.insert("entryId".to_string(), id);
            }
        }
        entry
            .entry("score".to_string())
            .or_insert_with(|| Value::from(0.0));
    }
    response
        .entry("blurred".to_string())
        .or_insert_with(|| Value::Bool(false));
    if !query.is_empty() || !response.contains_key("query") {
        response.insert("query".to_string(), Value::String(query.to_string()));
    }
    serde_json::to_string(&value).unwrap_or_else(|_| body.to_string())
}

fn paginated_news_response(body: &str, offset: u32, limit: u32) -> String {
    let Ok(mut value) = serde_json::from_str::<Value>(body) else {
        return body.to_string();
    };
    let Some(response) = value.as_object_mut() else {
        return body.to_string();
    };
    let total = response.get("total").and_then(Value::as_u64).unwrap_or(0);
    let Some(items) = response.get_mut("items").and_then(Value::as_array_mut) else {
        return body.to_string();
    };
    let skip = (offset % NEWS_PAGE_SIZE) as usize;
    let selected_items: Vec<Value> = items
        .iter()
        .skip(skip)
        .take(limit as usize)
        .cloned()
        .collect();
    let next_offset = offset + selected_items.len() as u32;
    let has_more = u64::from(next_offset) < total;

    response.insert("items".to_string(), Value::Array(selected_items));
    response.insert("offset".to_string(), Value::from(offset));
    response.insert("limit".to_string(), Value::from(limit));
    response.insert(
        "nextOffset".to_string(),
        if has_more {
            Value::from(next_offset)
        } else {
            Value::Null
        },
    );
    serde_json::to_string(&value).unwrap_or_else(|_| body.to_string())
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

fn bounded_limit(value: Option<u32>, default: u32) -> String {
    value.unwrap_or(default).clamp(1, 200).to_string()
}

fn bounded_offset(value: Option<u32>) -> String {
    value.unwrap_or(0).min(100_000).to_string()
}

fn bounded_days(value: Option<u32>) -> String {
    value.unwrap_or(7).clamp(1, 365).to_string()
}

#[tool_router]
impl UpdateNightMcp {
    #[tool(
        description = "Search the Update Night catalog for AI dev tools, skills, and MCP servers. Supports kind, category, pricing, component library, and pagination filters."
    )]
    async fn search(&self, Parameters(params): Parameters<SearchParams>) -> String {
        if params.q.trim().is_empty() || params.q.len() > 500 {
            return "Error: search text must contain between 1 and 500 characters".to_string();
        }
        if let Some(kind) = params.kind.as_deref() {
            if !ENTRY_KINDS.contains(&kind) {
                return "Error: invalid catalog kind".to_string();
            }
        }
        if params
            .category
            .as_deref()
            .is_some_and(|value| !CATEGORIES.contains(&value))
        {
            return "Error: invalid catalog category".to_string();
        }
        if params.pricing.as_deref().is_some_and(|value| {
            !["free", "freemium", "paid", "open-source", "unknown"].contains(&value)
        }) {
            return "Error: invalid pricing filter".to_string();
        }
        if let Some(library) = params.component_library_slug.as_deref() {
            if !is_safe_slug(library) {
                return "Error: invalid component library slug".to_string();
            }
        }

        if params.category.is_none()
            && params.pricing.is_none()
            && params.component_library_slug.is_none()
            && params.offset.unwrap_or(0) == 0
        {
            let Ok(url) = self.api_url(&["search"], &[]) else {
                return "Error: invalid Update Night API URL".to_string();
            };
            let response = self
                .post(
                    url,
                    serde_json::json!({
                        "q": params.q,
                        "kind": params.kind,
                        "limit": params.limit.unwrap_or(24).clamp(1, 50),
                    }),
                )
                .await;
            return search_ui_response(&response, "");
        }

        let mut query = vec![
            ("q", params.q.clone()),
            ("limit", bounded_limit(params.limit, 24)),
            ("offset", bounded_offset(params.offset)),
        ];
        if let Some(kind) = params.kind.as_deref() {
            query.push(("kind", kind.to_string()));
        }
        if let Some(category) = params.category {
            query.push(("category", category));
        }
        if let Some(pricing) = params.pricing {
            query.push(("pricing", pricing));
        }
        if let Some(library) = params.component_library_slug {
            query.push(("componentLibrarySlug", library));
        }
        let Ok(url) = self.api_url(&["entries"], &query) else {
            return "Error: invalid Update Night API URL".to_string();
        };
        let response = self.get(url).await;
        search_ui_response(&response, &params.q)
    }

    #[tool(
        description = "Get a single published catalog entry by kind and slug. Returns details, pricing, install snippet, and links."
    )]
    async fn get_entry(&self, Parameters(params): Parameters<GetEntryParams>) -> String {
        if !is_entry_reference(&params.kind, &params.slug) {
            return "Error: invalid catalog entry kind or slug".to_string();
        }
        let Ok(url) = self.api_url(&["entries", &params.kind, &params.slug], &[]) else {
            return "Error: invalid Update Night API URL".to_string();
        };
        self.get(url).await
    }

    #[tool(
        description = "Get the installable source files and integration plan for a published catalog entry."
    )]
    async fn get_entry_files(&self, Parameters(params): Parameters<GetEntryFilesParams>) -> String {
        if !is_entry_reference(&params.kind, &params.slug) {
            return "Error: invalid catalog entry kind or slug".to_string();
        }
        let Ok(url) = self.api_url(&["entries", &params.kind, &params.slug, "files"], &[]) else {
            return "Error: invalid Update Night API URL".to_string();
        };
        self.get(url).await
    }

    #[tool(description = "List published catalog entries by kind and category slug.")]
    async fn list_by_category(
        &self,
        Parameters(params): Parameters<ListByCategoryParams>,
    ) -> String {
        if !ENTRY_KINDS.contains(&params.kind.as_str())
            || !CATEGORIES.contains(&params.category.as_str())
        {
            return "Error: invalid catalog kind or category".to_string();
        }
        let query = [
            ("kind", params.kind),
            ("category", params.category),
            (
                "limit",
                params
                    .limit
                    .unwrap_or(12)
                    .clamp(1, CATEGORY_LIST_MAX)
                    .to_string(),
            ),
            ("offset", bounded_offset(params.offset)),
        ];
        let Ok(url) = self.api_url(&["entries"], &query) else {
            return "Error: invalid Update Night API URL".to_string();
        };
        self.get(url).await
    }

    #[tool(description = "List the categories used by the Update Night catalog.")]
    async fn list_categories(&self) -> String {
        serde_json::to_string(&CATEGORIES).unwrap_or_else(|error| error.to_string())
    }

    #[tool(description = "List recent news items from the Update Night news timeline.")]
    async fn list_news(&self, Parameters(params): Parameters<ListNewsParams>) -> String {
        let limit = params.limit.unwrap_or(24).clamp(1, 200);
        let offset = params.offset.unwrap_or(0).min(100_000);
        let api_page = offset / NEWS_PAGE_SIZE + 1;
        let query = [
            ("days", bounded_days(params.days)),
            ("limit", NEWS_PAGE_SIZE.to_string()),
            ("page", api_page.to_string()),
        ];
        let Ok(url) = self.api_url(&["news"], &query) else {
            return "Error: invalid Update Night API URL".to_string();
        };
        let response = self.get(url).await;
        paginated_news_response(&response, offset, limit)
    }
}

fn is_entry_reference(kind: &str, slug: &str) -> bool {
    ENTRY_KINDS.contains(&kind) && is_safe_slug(slug)
}

fn is_safe_slug(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 100
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        && !value.starts_with('-')
        && !value.ends_with('-')
        && !value.contains("--")
}

impl ServerHandler for UpdateNightMcp {
    fn get_info(&self) -> ServerInfo {
        ServerInfo {
            protocol_version: Default::default(),
            capabilities: ServerCapabilities::builder()
                .enable_tools()
                .enable_resources()
                .build(),
            server_info: Implementation {
                name: "updatenight".into(),
                version: "1.0.0".into(),
                title: None,
                description: None,
                icons: None,
                website_url: None,
            },
            instructions: Some(
                "Search, browse, and install files from the Update Night catalog.".into(),
            ),
        }
    }

    fn get_tool(&self, name: &str) -> Option<Tool> {
        Self::tool_router().get(name).cloned()
    }

    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, rmcp::ErrorData> {
        let mut tools = Self::tool_router().list_all();

        for tool in &mut tools {
            if tool.name == "search" {
                let mut meta = Meta::new();
                meta.insert(
                    "ui".to_string(),
                    serde_json::json!({ "resourceUri": SEARCH_UI_URI }),
                );
                tool.meta = Some(meta);
            }
        }

        Ok(ListToolsResult::with_all_items(tools))
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResult, rmcp::ErrorData> {
        let router = Self::tool_router();
        let ctx = ToolCallContext::new(self, request, context);
        router.call(ctx).await
    }

    async fn list_resources(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListResourcesResult, rmcp::ErrorData> {
        let resource = Annotated {
            raw: RawResource {
                uri: SEARCH_UI_URI.to_string(),
                name: "Search Results UI".to_string(),
                title: Some("Update Night Search".to_string()),
                description: Some("Interactive catalog cards with selection controls".to_string()),
                mime_type: Some("text/html;profile=mcp-app".to_string()),
                size: None,
                icons: None,
                meta: None,
            },
            annotations: None::<Annotations>,
        };

        Ok(ListResourcesResult::with_all_items(vec![resource]))
    }

    async fn read_resource(
        &self,
        request: ReadResourceRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> Result<ReadResourceResult, rmcp::ErrorData> {
        if request.uri != SEARCH_UI_URI {
            return Err(rmcp::ErrorData::resource_not_found(
                format!("unknown resource: {}", request.uri),
                None,
            ));
        }

        Ok(ReadResourceResult {
            contents: vec![ResourceContents::TextResourceContents {
                uri: SEARCH_UI_URI.to_string(),
                mime_type: Some("text/html;profile=mcp-app".to_string()),
                text: SEARCH_UI_HTML.to_string(),
                meta: None,
            }],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::{is_safe_slug, paginated_news_response, search_ui_response};
    use rmcp::{
        model::{CallToolRequestParams, CallToolResult},
        Peer, RoleClient, ServiceExt,
    };
    use serde_json::{json, Value};
    use std::{
        collections::BTreeMap,
        sync::{Arc, Mutex},
    };
    use tokio::{
        io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
        net::{TcpListener, TcpStream},
        task::JoinHandle,
    };

    #[derive(Debug)]
    struct FixtureRequest {
        method: String,
        target: String,
        headers: String,
        body: String,
    }

    struct ApiFixture {
        base_url: String,
        requests: Arc<Mutex<Vec<FixtureRequest>>>,
        task: JoinHandle<()>,
    }

    async fn start_api_fixture(expected_requests: usize) -> ApiFixture {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("fixture binds a loopback port");
        let address = listener.local_addr().expect("fixture address");
        let requests = Arc::new(Mutex::new(Vec::new()));
        let captured_requests = Arc::clone(&requests);
        let task = tokio::spawn(async move {
            for _ in 0..expected_requests {
                let (stream, _) = listener.accept().await.expect("fixture accepts request");
                let (mut stream, request) = read_fixture_request(stream).await;
                let (status, body) = fixture_response(&request);
                captured_requests
                    .lock()
                    .expect("request collection lock")
                    .push(request);
                write_fixture_response(&mut stream, status, &body).await;
            }
        });

        ApiFixture {
            base_url: format!("http://{address}"),
            requests,
            task,
        }
    }

    async fn read_fixture_request(stream: TcpStream) -> (TcpStream, FixtureRequest) {
        let mut reader = BufReader::new(stream);
        let mut request_line = String::new();
        reader
            .read_line(&mut request_line)
            .await
            .expect("request line is readable");
        let mut request_parts = request_line.split_whitespace();
        let method = request_parts.next().expect("request method").to_string();
        let target = request_parts.next().expect("request target").to_string();

        let mut headers = String::new();
        let mut content_length = 0;
        loop {
            let mut line = String::new();
            reader
                .read_line(&mut line)
                .await
                .expect("request header is readable");
            if line == "\r\n" || line == "\n" {
                break;
            }
            if let Some((name, value)) = line.split_once(':') {
                if name.eq_ignore_ascii_case("content-length") {
                    content_length = value.trim().parse().expect("valid content length");
                }
            }
            headers.push_str(&line);
        }

        let mut body = vec![0; content_length];
        reader
            .read_exact(&mut body)
            .await
            .expect("request body is readable");
        let stream = reader.into_inner();
        let body = String::from_utf8(body).expect("fixture request body is UTF-8");
        (
            stream,
            FixtureRequest {
                method,
                target,
                headers,
                body,
            },
        )
    }

    fn fixture_response(request: &FixtureRequest) -> (u16, String) {
        if request.method == "POST" && request.target == "/api/search" {
            return (
                200,
                json!({
                    "items": [{
                        "entryId": "semantic-entry",
                        "kind": "tool",
                        "name": "Semantic Fixture",
                        "pricing": "free",
                        "score": 0.91,
                        "slug": "semantic-fixture",
                        "tagline": "A semantic result"
                    }],
                    "total": 1,
                    "query": "semantic test",
                    "blurred": false
                })
                .to_string(),
            );
        }

        if request.method != "GET" {
            return (405, "{\"error\":\"method not allowed\"}".to_string());
        }

        if request.target == "/api/entries/tool/fixture-tool" {
            return (
                200,
                json!({
                    "kind": "tool",
                    "slug": "fixture-tool",
                    "name": "Fixture Tool",
                    "installSnippet": "bun add fixture-tool"
                })
                .to_string(),
            );
        }
        if request.target == "/api/entries/tool/missing-tool" {
            return (404, "{\"error\":\"not found\"}".to_string());
        }
        if request.target == "/api/entries/tool/broken-tool" {
            return (500, "{\"error\":\"internal details\"}".to_string());
        }
        if request.target == "/api/entries/component/fixture-component/files" {
            return (
                200,
                json!({
                    "files": [{"path": "src/button.tsx", "content": "export {};"}],
                    "integrationPlan": "Install peer dependencies first."
                })
                .to_string(),
            );
        }
        if request.target.starts_with("/api/entries?") {
            let url = reqwest::Url::parse(&format!("http://fixture{}", request.target))
                .expect("entry request target is a URL");
            let query = url.query_pairs().collect::<BTreeMap<_, _>>();
            if query.get("q").is_some() {
                return (
                    200,
                    json!({
                        "items": [{
                            "_id": "filtered-entry",
                            "kind": "component",
                            "name": "Filtered Component",
                            "pricing": "free",
                            "slug": "filtered-component",
                            "tagline": "A filtered result"
                        }],
                        "total": 250
                    })
                    .to_string(),
                );
            }
            return (
                200,
                json!({
                    "items": [{
                        "_id": "category-entry",
                        "kind": "skill",
                        "name": "Fixture Skill",
                        "slug": "fixture-skill",
                        "tagline": "A category result"
                    }],
                    "total": 1
                })
                .to_string(),
            );
        }
        if request.target.starts_with("/api/news?") {
            let url = reqwest::Url::parse(&format!("http://fixture{}", request.target))
                .expect("news request target is a URL");
            let query = url.query_pairs().collect::<BTreeMap<_, _>>();
            let page = query
                .get("page")
                .expect("news request includes page")
                .parse::<u32>()
                .expect("news page is numeric");
            let first_item = (page - 1) * 200;
            let items = (first_item..first_item + 200)
                .map(|index| json!({"id": index}))
                .collect::<Vec<_>>();
            return (200, json!({"items": items, "total": 100_500}).to_string());
        }

        (404, "{\"error\":\"unexpected fixture path\"}".to_string())
    }

    async fn write_fixture_response(stream: &mut TcpStream, status: u16, body: &str) {
        let reason = match status {
            200 => "OK",
            404 => "Not Found",
            405 => "Method Not Allowed",
            _ => "Internal Server Error",
        };
        let response = format!(
            "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        stream
            .write_all(response.as_bytes())
            .await
            .expect("fixture response is writable");
    }

    fn tool_arguments(value: Value) -> serde_json::Map<String, Value> {
        value.as_object().expect("tool args are an object").clone()
    }

    async fn call_tool(
        peer: &Peer<RoleClient>,
        name: &'static str,
        arguments: Value,
    ) -> CallToolResult {
        peer.call_tool(CallToolRequestParams {
            meta: None,
            name: name.into(),
            arguments: Some(tool_arguments(arguments)),
            task: None,
        })
        .await
        .expect("MCP tool call succeeds")
    }

    fn text_content(result: CallToolResult) -> String {
        result
            .content
            .first()
            .and_then(|content| content.raw.as_text())
            .map(|content| content.text.clone())
            .expect("tool returns text content")
    }

    fn json_content(result: CallToolResult) -> Value {
        let text = text_content(result);
        serde_json::from_str(&text)
            .unwrap_or_else(|error| panic!("tool content was not JSON ({error}): {text:?}"))
    }

    fn query_pairs(target: &str) -> BTreeMap<String, String> {
        reqwest::Url::parse(&format!("http://fixture{target}"))
            .expect("fixture target is a URL")
            .query_pairs()
            .map(|(key, value)| (key.into_owned(), value.into_owned()))
            .collect()
    }

    #[test]
    fn encodes_database_entry_ids_for_the_search_app() {
        let result = search_ui_response(
            r#"{"items":[{"_id":"entry-1","kind":"component","name":"Button","slug":"shadcn-button","tagline":"A button","pricing":"open-source","componentLibrarySlug":"shadcn-ui","componentSlug":"button"}],"total":1}"#,
            "button",
        );
        let value: Value = serde_json::from_str(&result).expect("valid JSON result");

        assert_eq!(value["blurred"], false);
        assert_eq!(value["query"], "button");
        assert_eq!(value["items"][0]["entryId"], "entry-1");
        assert_eq!(value["items"][0]["score"], 0.0);
    }

    #[test]
    fn rejects_path_like_entry_slugs() {
        assert!(is_safe_slug("shadcn-button"));
        assert!(!is_safe_slug("../secrets"));
        assert!(!is_safe_slug("two--dashes"));
        assert!(!is_safe_slug("Uppercase"));
    }

    #[test]
    fn paginates_news_using_the_api_page_size() {
        let items: Vec<Value> = (200..205).map(Value::from).collect();
        let response = serde_json::json!({ "items": items, "total": 250 });
        let result = paginated_news_response(&response.to_string(), 201, 3);
        let value: Value = serde_json::from_str(&result).expect("valid JSON result");

        assert_eq!(value["items"], serde_json::json!([201, 202, 203]));
        assert_eq!(value["offset"], 201);
        assert_eq!(value["nextOffset"], 204);
    }

    #[tokio::test]
    async fn advertised_tools_call_the_public_api_and_preserve_failure_contracts() {
        let fixture = start_api_fixture(9).await;
        let base = fixture.base_url.clone();

        let (server_transport, client_transport) = tokio::io::duplex(65_536);
        let server_task = tokio::spawn(async move {
            let server = super::UpdateNightMcp {
                client: reqwest::Client::new(),
                token: "fixture-token".to_string(),
                base,
            }
            .serve(server_transport)
            .await
            .expect("MCP server starts");
            server.waiting().await.expect("MCP server shuts down");
        });
        let client = rmcp::serve_client((), client_transport)
            .await
            .expect("MCP client connects");

        let mut tools = client
            .peer()
            .list_all_tools()
            .await
            .expect("tool discovery succeeds")
            .into_iter()
            .map(|tool| tool.name.to_string())
            .collect::<Vec<_>>();
        tools.sort();
        assert_eq!(
            tools,
            [
                "get_entry",
                "get_entry_files",
                "list_by_category",
                "list_categories",
                "list_news",
                "search"
            ]
        );

        let semantic_search = json_content(
            call_tool(
                client.peer(),
                "search",
                json!({"q": "semantic test", "kind": "tool", "limit": 5}),
            )
            .await,
        );
        assert_eq!(semantic_search["blurred"], false);
        assert_eq!(semantic_search["query"], "semantic test");
        assert_eq!(semantic_search["items"][0]["entryId"], "semantic-entry");

        let filtered_search = json_content(
            call_tool(
                client.peer(),
                "search",
                json!({
                    "q": "vector database",
                    "kind": "component",
                    "category": "ui",
                    "pricing": "free",
                    "componentLibrarySlug": "shadcn-ui",
                    "limit": 999,
                    "offset": 201
                }),
            )
            .await,
        );
        assert_eq!(filtered_search["items"][0]["entryId"], "filtered-entry");
        assert_eq!(filtered_search["items"][0]["score"], 0.0);
        assert_eq!(filtered_search["query"], "vector database");

        let detail = json_content(
            call_tool(
                client.peer(),
                "get_entry",
                json!({"kind": "tool", "slug": "fixture-tool"}),
            )
            .await,
        );
        assert_eq!(detail["name"], "Fixture Tool");
        assert_eq!(detail["installSnippet"], "bun add fixture-tool");

        let missing_detail = text_content(
            call_tool(
                client.peer(),
                "get_entry",
                json!({"kind": "tool", "slug": "missing-tool"}),
            )
            .await,
        );
        assert!(missing_detail.contains("404"));
        assert!(!missing_detail.contains("not found"));

        let failed_detail = text_content(
            call_tool(
                client.peer(),
                "get_entry",
                json!({"kind": "tool", "slug": "broken-tool"}),
            )
            .await,
        );
        assert!(failed_detail.contains("500"));
        assert!(!failed_detail.contains("internal details"));

        let invalid_slug = text_content(
            call_tool(
                client.peer(),
                "get_entry",
                json!({"kind": "tool", "slug": "../secrets"}),
            )
            .await,
        );
        assert_eq!(invalid_slug, "Error: invalid catalog entry kind or slug");

        let files = json_content(
            call_tool(
                client.peer(),
                "get_entry_files",
                json!({"kind": "component", "slug": "fixture-component"}),
            )
            .await,
        );
        assert_eq!(files["files"][0]["path"], "src/button.tsx");
        assert_eq!(files["integrationPlan"], "Install peer dependencies first.");

        let category_entries = json_content(
            call_tool(
                client.peer(),
                "list_by_category",
                json!({"kind": "skill", "category": "rag", "limit": 4, "offset": 10}),
            )
            .await,
        );
        assert_eq!(category_entries["items"][0]["slug"], "fixture-skill");

        let categories: Vec<String> = serde_json::from_str(&text_content(
            call_tool(client.peer(), "list_categories", json!({})).await,
        ))
        .expect("category tool returns a JSON list");
        assert!(categories.contains(&"agent-framework".to_string()));
        assert!(categories.contains(&"llm".to_string()));
        assert!(categories.contains(&"search".to_string()));

        let news = json_content(
            call_tool(
                client.peer(),
                "list_news",
                json!({"days": 30, "limit": 2, "offset": 201}),
            )
            .await,
        );
        assert_eq!(news["items"], json!([{"id": 201}, {"id": 202}]));
        assert_eq!(news["total"], 100_500);
        assert_eq!(news["nextOffset"], 203);

        let clamped_news = json_content(
            call_tool(
                client.peer(),
                "list_news",
                json!({"days": 0, "limit": 0, "offset": 100_001}),
            )
            .await,
        );
        assert_eq!(clamped_news["items"], json!([{"id": 100_000}]));
        assert_eq!(clamped_news["offset"], 100_000);
        assert_eq!(clamped_news["limit"], 1);
        assert_eq!(clamped_news["nextOffset"], 100_001);

        client.cancel().await.expect("MCP client shuts down");
        server_task.await.expect("MCP server task completes");
        fixture.task.await.expect("API fixture completes");

        let requests = fixture.requests.lock().expect("request collection lock");
        assert_eq!(requests.len(), 9);
        assert!(
            requests.iter().all(|request| request
                .headers
                .to_ascii_lowercase()
                .contains("authorization: bearer fixture-token")),
            "every public API request must carry the saved MCP token"
        );

        let semantic_request = &requests[0];
        assert_eq!(semantic_request.method, "POST");
        assert_eq!(semantic_request.target, "/api/search");
        assert_eq!(
            serde_json::from_str::<Value>(&semantic_request.body).expect("search JSON"),
            json!({"q": "semantic test", "kind": "tool", "limit": 5})
        );

        let filtered_request = &requests[1];
        assert_eq!(filtered_request.method, "GET");
        assert_eq!(
            query_pairs(&filtered_request.target),
            BTreeMap::from([
                ("q".to_string(), "vector database".to_string()),
                ("limit".to_string(), "200".to_string()),
                ("offset".to_string(), "201".to_string()),
                ("kind".to_string(), "component".to_string()),
                ("category".to_string(), "ui".to_string()),
                ("pricing".to_string(), "free".to_string()),
                ("componentLibrarySlug".to_string(), "shadcn-ui".to_string()),
            ])
        );
        assert_eq!(requests[2].target, "/api/entries/tool/fixture-tool");
        assert_eq!(requests[3].target, "/api/entries/tool/missing-tool");
        assert_eq!(requests[4].target, "/api/entries/tool/broken-tool");
        assert_eq!(
            requests[5].target,
            "/api/entries/component/fixture-component/files"
        );
        assert_eq!(
            query_pairs(&requests[6].target),
            BTreeMap::from([
                ("kind".to_string(), "skill".to_string()),
                ("category".to_string(), "rag".to_string()),
                ("limit".to_string(), "4".to_string()),
                ("offset".to_string(), "10".to_string()),
            ])
        );
        assert_eq!(
            query_pairs(&requests[7].target),
            BTreeMap::from([
                ("days".to_string(), "30".to_string()),
                ("limit".to_string(), "200".to_string()),
                ("page".to_string(), "2".to_string()),
            ])
        );
        assert_eq!(
            query_pairs(&requests[8].target),
            BTreeMap::from([
                ("days".to_string(), "1".to_string()),
                ("limit".to_string(), "200".to_string()),
                ("page".to_string(), "501".to_string()),
            ])
        );
    }
}

#[cfg(test)]
mod security_tests {
    use super::*;

    fn server(base: &str) -> UpdateNightMcp {
        UpdateNightMcp {
            client: reqwest::Client::new(),
            token: "fixture-token".to_string(),
            base: base.to_string(),
        }
    }

    #[test]
    fn entry_requests_cannot_escape_the_entry_route() {
        assert!(is_entry_reference("tool", "ordinary-tool"));
        assert_eq!(
            server("https://server.updatenight.com")
                .api_url(&["entries", "tool", "ordinary-tool"], &[])
                .unwrap()
                .as_str(),
            "https://server.updatenight.com/api/entries/tool/ordinary-tool"
        );
        for slug in [
            "..",
            "../admin",
            "%2e%2e",
            "thing?admin=1",
            "a/b",
            "a#b",
            "",
        ] {
            assert!(!is_entry_reference("tool", slug));
        }
        assert!(!is_entry_reference("../admin", "ordinary"));
    }

    #[test]
    fn requests_use_the_validated_base_and_encode_path_segments() {
        let url = server("http://127.0.0.1:3000")
            .api_url(&["entries", "tool", "../admin?x=1#y"], &[])
            .unwrap();
        assert_eq!(url.origin().ascii_serialization(), "http://127.0.0.1:3000");
        assert!(url.path().starts_with("/api/entries/tool/"));
        assert!(url.query().is_none());
        assert!(url.fragment().is_none());
        assert_eq!(url.path_segments().unwrap().count(), 4);
    }
}
