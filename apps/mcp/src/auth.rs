use std::future::Future;
use std::time::Duration;

use reqwest::Client;
use serde::Deserialize;
use tokio::time::{sleep, Instant};

use crate::config::{self, Config};

const CLIENT_ID: &str = "updatenight-mcp";
/// The longest wait between two polls, however often the server was silent.
const MAX_INTERVAL: Duration = Duration::from_secs(60);

#[derive(Deserialize)]
struct DeviceCodeResponse {
    device_code: String,
    user_code: String,
    verification_uri: String,
    verification_uri_complete: Option<String>,
    interval: Option<u64>,
    expires_in: Option<u64>,
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: Option<String>,
    error: Option<String>,
}

/// What one poll says about the code. `Unreachable` is every poll without a
/// usable answer: no connection, a timeout, a server error, too many requests.
#[cfg_attr(test, derive(Debug, PartialEq, Eq))]
enum PollAnswer {
    Authorized(String),
    Pending,
    SlowDown,
    Unreachable,
    Refused(String),
}

struct PollPlan {
    interval: Duration,
    /// Added to the interval when the server is busy or does not answer.
    backoff: Duration,
    /// How long the code can be approved.
    lifetime: Duration,
}

pub fn api_base() -> String {
    std::env::var("UPDATENIGHT_API_URL")
        .unwrap_or_else(|_| "https://api.updatenight.com".to_string())
}

pub async fn ensure_token(client: &Client, base: &str) -> anyhow::Result<String> {
    let cfg = config::load();
    if let Some(token) = cfg
        .access_token
        .filter(|_| cfg.issuer.as_deref() == Some(base))
    {
        return Ok(token);
    }
    device_auth_flow(client, base).await
}

async fn device_auth_flow(client: &Client, base: &str) -> anyhow::Result<String> {
    let resp: DeviceCodeResponse = {
        let url = format!("{base}/api/auth/device/code");
        let body = serde_json::json!({ "client_id": CLIENT_ID });
        let mut attempt = 0u32;
        loop {
            match client.post(&url).json(&body).send().await {
                Ok(r) => break r.error_for_status()?.json::<DeviceCodeResponse>().await?,
                Err(e) if e.is_connect() && attempt < 15 => {
                    attempt += 1;
                    eprintln!("Waiting for server to be ready... ({attempt}/15)");
                    sleep(Duration::from_secs(2)).await;
                }
                Err(e) => return Err(e.into()),
            }
        }
    };

    let url = resp
        .verification_uri_complete
        .as_deref()
        .unwrap_or(&resp.verification_uri);

    eprintln!("\nUpdate Night MCP - Authentication required");
    eprintln!("Visit: {}", crate::security::terminal_text(url));
    eprintln!(
        "Code:  {}\n",
        crate::security::terminal_text(&resp.user_code)
    );

    crate::security::http_url(url)?;
    if let Err(error) = crate::security::open_url(url) {
        eprintln!(
            "Open the authorization URL manually: {}",
            crate::security::terminal_text(&error.to_string())
        );
    }

    let device_code = resp.device_code.as_str();
    let plan = PollPlan {
        interval: Duration::from_secs(resp.interval.unwrap_or(5).clamp(5, 60)),
        backoff: Duration::from_secs(5),
        lifetime: Duration::from_secs(resp.expires_in.unwrap_or(1800).min(86_400)),
    };
    let token = poll_for_token(plan, || request_token(client, base, device_code)).await?;
    config::save(&Config {
        access_token: Some(token.clone()),
        issuer: Some(base.to_owned()),
    })?;
    eprintln!("Authorized.\n");
    Ok(token)
}

/// A client whose requests end after `timeout`, the answer included.
pub fn http_client(timeout: Duration) -> anyhow::Result<Client> {
    Ok(Client::builder().timeout(timeout).build()?)
}

/// Asks until the code is approved, refused or expired. A poll without a usable
/// answer says nothing about the code, so it only makes the next one later.
async fn poll_for_token<P, F>(plan: PollPlan, mut poll: P) -> anyhow::Result<String>
where
    P: FnMut() -> F,
    F: Future<Output = PollAnswer>,
{
    let deadline = Instant::now() + plan.lifetime;
    let mut interval = plan.interval;
    let mut answered = true;
    loop {
        sleep(interval).await;
        if Instant::now() >= deadline {
            break;
        }
        let answer = poll().await;
        answered = !matches!(answer, PollAnswer::Unreachable);
        match answer {
            PollAnswer::Authorized(token) => return Ok(token),
            PollAnswer::Pending => {}
            PollAnswer::SlowDown | PollAnswer::Unreachable => {
                interval = (interval + plan.backoff).min(MAX_INTERVAL);
            }
            PollAnswer::Refused(error) => {
                return Err(anyhow::anyhow!(
                    "Auth error: {}",
                    crate::security::terminal_text(&error)
                ))
            }
        }
    }
    if answered {
        anyhow::bail!("Authorization timed out. Start the server again to get a new code.");
    }
    anyhow::bail!(
        "Authorization timed out: Update Night did not answer. Check your connection, then start the server again."
    );
}

async fn request_token(client: &Client, base: &str, device_code: &str) -> PollAnswer {
    let sent = client
        .post(format!("{base}/api/auth/device/token"))
        .json(&serde_json::json!({
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
            "device_code": device_code,
            "client_id": CLIENT_ID,
        }))
        .send()
        .await;
    let Ok(response) = sent else {
        return PollAnswer::Unreachable;
    };
    let status = response.status().as_u16();
    match response.text().await {
        Ok(body) => read_poll_answer(status, &body),
        Err(_) => PollAnswer::Unreachable,
    }
}

fn read_poll_answer(status: u16, body: &str) -> PollAnswer {
    if status == 429 || status >= 500 {
        return PollAnswer::Unreachable;
    }
    let Ok(answer) = serde_json::from_str::<TokenResponse>(body) else {
        return PollAnswer::Unreachable;
    };
    if let Some(token) = answer.access_token.filter(|token| !token.is_empty()) {
        return PollAnswer::Authorized(token);
    }
    match answer.error.as_deref() {
        Some("authorization_pending") => PollAnswer::Pending,
        Some("slow_down") => PollAnswer::SlowDown,
        Some(error) => PollAnswer::Refused(error.to_owned()),
        None => PollAnswer::Unreachable,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::VecDeque;
    use std::future::ready;
    use tokio::net::TcpListener;
    use tokio::time::timeout;

    const TEST_LIMIT: Duration = Duration::from_secs(10);

    fn plan(lifetime: Duration) -> PollPlan {
        PollPlan {
            interval: Duration::from_millis(1),
            backoff: Duration::from_millis(1),
            lifetime,
        }
    }

    #[test]
    fn reads_what_a_poll_answer_says_about_the_code() {
        let cases = [
            (
                200,
                r#"{"access_token":"token-1"}"#,
                PollAnswer::Authorized("token-1".to_owned()),
            ),
            (
                400,
                r#"{"error":"authorization_pending"}"#,
                PollAnswer::Pending,
            ),
            (400, r#"{"error":"slow_down"}"#, PollAnswer::SlowDown),
            (
                400,
                r#"{"error":"access_denied"}"#,
                PollAnswer::Refused("access_denied".to_owned()),
            ),
            (
                400,
                r#"{"error":"expired_token"}"#,
                PollAnswer::Refused("expired_token".to_owned()),
            ),
            (
                429,
                r#"{"error":"Too many requests"}"#,
                PollAnswer::Unreachable,
            ),
            (
                500,
                r#"{"error":"Internal Server Error"}"#,
                PollAnswer::Unreachable,
            ),
            (502, "<html>Bad gateway</html>", PollAnswer::Unreachable),
            (200, "<html>Sign in to Wi-Fi</html>", PollAnswer::Unreachable),
            (200, "{}", PollAnswer::Unreachable),
        ];
        for (status, body, expected) in cases {
            assert_eq!(read_poll_answer(status, body), expected, "{status} {body}");
        }
    }

    #[tokio::test]
    async fn sign_in_goes_on_after_a_poll_without_an_answer() {
        let mut answers = VecDeque::from([
            PollAnswer::Pending,
            PollAnswer::Unreachable,
            PollAnswer::SlowDown,
            PollAnswer::Authorized("token-1".to_owned()),
        ]);
        let token = poll_for_token(plan(TEST_LIMIT), || {
            ready(answers.pop_front().expect("no poll after the approval"))
        })
        .await
        .expect("the sign-in succeeds");

        assert_eq!(token, "token-1");
        assert!(answers.is_empty());
    }

    #[tokio::test]
    async fn sign_in_stops_when_the_code_expires() {
        let lifetime = Duration::from_millis(30);
        let silent = timeout(
            TEST_LIMIT,
            poll_for_token(plan(lifetime), || ready(PollAnswer::Unreachable)),
        )
        .await
        .expect("the sign-in ends")
        .expect_err("no token");
        assert!(silent.to_string().contains("did not answer"));

        let ignored = timeout(
            TEST_LIMIT,
            poll_for_token(plan(lifetime), || ready(PollAnswer::Pending)),
        )
        .await
        .expect("the sign-in ends")
        .expect_err("no token");
        assert!(ignored.to_string().contains("timed out"));
        assert!(!ignored.to_string().contains("did not answer"));
    }

    #[tokio::test]
    async fn sign_in_stops_at_a_refusal() {
        let mut polls = 0;
        let error = poll_for_token(plan(TEST_LIMIT), || {
            polls += 1;
            ready(PollAnswer::Refused("access_denied".to_owned()))
        })
        .await
        .expect_err("no token");

        assert_eq!(error.to_string(), "Auth error: access_denied");
        assert_eq!(polls, 1);
    }

    #[tokio::test]
    async fn a_closed_or_silent_server_is_unreachable() {
        let client = http_client(Duration::from_millis(200)).expect("client");

        let closed = TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let closed_base = format!("http://{}", closed.local_addr().expect("address"));
        drop(closed);
        let answer = timeout(TEST_LIMIT, request_token(&client, &closed_base, "code"))
            .await
            .expect("a closed port is not waited for");
        assert_eq!(answer, PollAnswer::Unreachable);

        // The connection opens, but nobody ever answers on it.
        let silent = TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let silent_base = format!("http://{}", silent.local_addr().expect("address"));
        let answer = timeout(TEST_LIMIT, request_token(&client, &silent_base, "code"))
            .await
            .expect("a silent server is not waited for");
        assert_eq!(answer, PollAnswer::Unreachable);
    }
}
