use rmcp::{
    handler::server::{tool::ToolCallContext, wrapper::Parameters},
    model::{
        Annotated, Annotations, CallToolRequestParams, CallToolResult, Implementation,
        ListResourcesResult, ListToolsResult, Meta, PaginatedRequestParams, RawResource,
        ReadResourceRequestParams, ReadResourceResult, ResourceContents, ServerCapabilities,
        ServerInfo, Tool,
    },
    service::RequestContext,
    tool, tool_router, RoleServer, ServerHandler,
};

use super::responses::{paginated_news_response, search_ui_response};
use super::validation::{
    bounded_days, bounded_limit, bounded_offset, is_entry_reference, is_safe_handle, is_safe_slug,
};
use super::{
    GetEntryFilesParams, GetEntryParams, ListByCategoryParams, ListNewsParams, SearchParams,
    UpdateNightMcp, UsageLeaderboardParams, UserUsageParams, CATEGORIES, CATEGORY_LIST_MAX,
    ENTRY_KINDS, NEWS_PAGE_SIZE, SEARCH_UI_HTML, SEARCH_UI_URI, USAGE_PERIODS, USAGE_RANKS,
};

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
            let response = self
                .post_api(
                    &["search"],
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
        let response = self.get_api(&["entries"], &query).await;
        search_ui_response(&response, &params.q)
    }

    #[tool(
        description = "Get a single published catalog entry by kind and slug. Returns details, pricing, install snippet, and links."
    )]
    async fn get_entry(&self, Parameters(params): Parameters<GetEntryParams>) -> String {
        if !is_entry_reference(&params.kind, &params.slug) {
            return "Error: invalid catalog entry kind or slug".to_string();
        }
        self.get_api(&["entries", &params.kind, &params.slug], &[])
            .await
    }

    #[tool(
        description = "Get the installable source files and integration plan for a published catalog entry."
    )]
    async fn get_entry_files(&self, Parameters(params): Parameters<GetEntryFilesParams>) -> String {
        if !is_entry_reference(&params.kind, &params.slug) {
            return "Error: invalid catalog entry kind or slug".to_string();
        }
        self.get_api(&["entries", &params.kind, &params.slug, "files"], &[])
            .await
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
        self.get_api(&["entries"], &query).await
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
        let response = self.get_api(&["news"], &query).await;
        paginated_news_response(&response, offset, limit)
    }

    #[tool(
        description = "The public token usage leaderboard of Update Night builders who opted in: tokens and US dollar spend of Claude Code, Codex and Gemini CLI. Rank by tokens or spend over today (UTC), the last 7 days or all time."
    )]
    async fn get_usage_leaderboard(
        &self,
        Parameters(params): Parameters<UsageLeaderboardParams>,
    ) -> String {
        let rank = params.rank.unwrap_or_else(|| "tokens".to_string());
        let period = params.period.unwrap_or_else(|| "week".to_string());
        if !USAGE_RANKS.contains(&rank.as_str()) {
            return "Error: rank must be tokens or spend".to_string();
        }
        if !USAGE_PERIODS.contains(&period.as_str()) {
            return "Error: period must be day, week or all".to_string();
        }
        let query = [
            ("rank", rank),
            ("period", period),
            (
                "limit",
                params.limit.unwrap_or(25).clamp(1, 100).to_string(),
            ),
        ];
        self.get_api(&["usage", "leaderboard"], &query).await
    }

    #[tool(
        description = "A builder's public token usage by profile handle: totals, the last 90 days, tools, models, top projects by spend and streaks. Only for people who share usage on their profile."
    )]
    async fn get_user_usage(&self, Parameters(params): Parameters<UserUsageParams>) -> String {
        let handle = params
            .handle
            .trim()
            .trim_start_matches('@')
            .to_ascii_lowercase();
        if !is_safe_handle(&handle) {
            return "Error: invalid profile handle".to_string();
        }
        self.get_api(&["usage", "users", &handle], &[]).await
    }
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
