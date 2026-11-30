use super::validation::is_entry_reference;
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
