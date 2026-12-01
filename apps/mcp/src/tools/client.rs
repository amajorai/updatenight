use serde_json::Value;

use super::UpdateNightMcp;

const INVALID_API_URL: &str = "Error: invalid Update Night API URL";

impl UpdateNightMcp {
    pub(super) fn api_url(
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

    /// GETs an API path and returns the body, or the error text for the tool.
    pub(super) async fn get_api(&self, path_segments: &[&str], query: &[(&str, String)]) -> String {
        let Ok(url) = self.api_url(path_segments, query) else {
            return INVALID_API_URL.to_string();
        };
        self.send(self.client.get(url)).await
    }

    /// POSTs a JSON body to an API path and returns the body, or the error text.
    pub(super) async fn post_api(&self, path_segments: &[&str], body: Value) -> String {
        let Ok(url) = self.api_url(path_segments, &[]) else {
            return INVALID_API_URL.to_string();
        };
        self.send(self.client.post(url).json(&body)).await
    }

    async fn send(&self, request: reqwest::RequestBuilder) -> String {
        match request.bearer_auth(&self.token).send().await {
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
