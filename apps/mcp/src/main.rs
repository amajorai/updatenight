mod auth;
mod config;
mod security;
mod tools;

use std::time::Duration;

use rmcp::{transport::stdio, ServiceExt};
use tools::UpdateNightMcp;

/// No request may wait forever: a connection can go silent without closing.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let client = auth::http_client(REQUEST_TIMEOUT)?;
    let url = security::http_url(&auth::api_base())?;
    anyhow::ensure!(
        url.path() == "/" && url.query().is_none() && url.fragment().is_none(),
        "API URL must be an origin"
    );
    let base = url.origin().ascii_serialization();
    let token = auth::ensure_token(&client, &base).await?;

    let service = UpdateNightMcp {
        client,
        token,
        base,
    };
    let server = service.serve(stdio()).await?;
    server.waiting().await?;

    Ok(())
}
