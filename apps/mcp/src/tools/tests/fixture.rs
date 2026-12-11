use serde_json::json;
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
pub(super) struct FixtureRequest {
    pub(super) method: String,
    pub(super) target: String,
    pub(super) headers: String,
    pub(super) body: String,
}

pub(super) struct ApiFixture {
    pub(super) base_url: String,
    pub(super) requests: Arc<Mutex<Vec<FixtureRequest>>>,
    pub(super) task: JoinHandle<()>,
}

pub(super) async fn start_api_fixture(expected_requests: usize) -> ApiFixture {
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
    if request.target.starts_with("/api/usage/leaderboard?") {
        return (
            200,
            json!({
                "count": 1,
                "items": [{"handle": "ada", "rank": 1, "tokens": 1200, "costUsd": 0.5}],
                "period": "day",
                "rank": "spend"
            })
            .to_string(),
        );
    }
    if request.target == "/api/usage/users/ada" {
        return (
            200,
            json!({"profile": {"handle": "ada"}, "summary": {"totals": {"tokens": 1200}}})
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
