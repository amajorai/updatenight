use super::responses::{paginated_news_response, search_ui_response};
use super::router::search_body;
use super::validation::{is_safe_handle, is_safe_slug, is_search_text};
use fixture::start_api_fixture;
use rmcp::{
    model::{CallToolRequestParams, CallToolResult},
    Peer, RoleClient, ServiceExt,
};
use serde_json::{json, Value};
use std::collections::BTreeMap;

mod fixture;

fn tool_arguments(value: Value) -> serde_json::Map<String, Value> {
    value.as_object().expect("tool args are an object").clone()
}

async fn call_tool(
    peer: &Peer<RoleClient>,
    name: &'static str,
    arguments: Value,
) -> CallToolResult {
    peer.call_tool(CallToolRequestParams::new(name).with_arguments(tool_arguments(arguments)))
        .await
        .expect("MCP tool call succeeds")
}

fn text_content(result: CallToolResult) -> String {
    result
        .content
        .first()
        .and_then(|content| content.as_text())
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
fn counts_search_text_in_characters_like_the_api() {
    assert!(is_search_text("button"));
    assert!(is_search_text(&"a".repeat(500)));
    assert!(is_search_text(&"\u{6309}".repeat(500)));
    assert!(!is_search_text(&"a".repeat(501)));
    assert!(!is_search_text(&"\u{6309}".repeat(501)));
    assert!(!is_search_text("  "));
}

#[test]
fn leaves_out_the_kind_of_a_search_without_one() {
    assert_eq!(
        search_body("bun", None, None),
        json!({"q": "bun", "limit": 24})
    );
    assert_eq!(
        search_body("bun", Some("tool"), Some(80)),
        json!({"q": "bun", "kind": "tool", "limit": 50})
    );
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
    let fixture = start_api_fixture(11).await;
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
            "get_usage_leaderboard",
            "get_user_usage",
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
    assert!(categories.contains(&"ai-agents".to_string()));
    assert!(categories.contains(&"developer-tools".to_string()));
    assert!(!categories.contains(&"agent-framework".to_string()));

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

    let leaderboard = json_content(
        call_tool(
            client.peer(),
            "get_usage_leaderboard",
            json!({"rank": "spend", "period": "day", "limit": 500}),
        )
        .await,
    );
    assert_eq!(leaderboard["items"][0]["handle"], "ada");
    let bad_rank = text_content(
        call_tool(
            client.peer(),
            "get_usage_leaderboard",
            json!({"rank": "cost"}),
        )
        .await,
    );
    assert_eq!(bad_rank, "Error: rank must be tokens or spend");

    let usage =
        json_content(call_tool(client.peer(), "get_user_usage", json!({"handle": "@Ada"})).await);
    assert_eq!(usage["summary"]["totals"]["tokens"], 1200);
    let bad_handle =
        text_content(call_tool(client.peer(), "get_user_usage", json!({"handle": "../me"})).await);
    assert_eq!(bad_handle, "Error: invalid profile handle");

    client.cancel().await.expect("MCP client shuts down");
    server_task.await.expect("MCP server task completes");
    fixture.task.await.expect("API fixture completes");

    let requests = fixture.requests.lock().expect("request collection lock");
    assert_eq!(requests.len(), 11);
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
    assert_eq!(
        query_pairs(&requests[9].target),
        BTreeMap::from([
            ("rank".to_string(), "spend".to_string()),
            ("period".to_string(), "day".to_string()),
            ("limit".to_string(), "100".to_string()),
        ])
    );
    assert_eq!(requests[10].target, "/api/usage/users/ada");
}

#[test]
fn accepts_only_profile_handles() {
    assert!(is_safe_handle("ada"));
    assert!(is_safe_handle("ada_l-9"));
    assert!(!is_safe_handle("ad"));
    assert!(!is_safe_handle("-ada"));
    assert!(!is_safe_handle("Ada"));
    assert!(!is_safe_handle("../me"));
    assert!(!is_safe_handle("a".repeat(25).as_str()));
}
