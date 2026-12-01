use super::ENTRY_KINDS;

pub(super) fn bounded_limit(value: Option<u32>, default: u32) -> String {
    value.unwrap_or(default).clamp(1, 200).to_string()
}

pub(super) fn bounded_offset(value: Option<u32>) -> String {
    value.unwrap_or(0).min(100_000).to_string()
}

pub(super) fn bounded_days(value: Option<u32>) -> String {
    value.unwrap_or(7).clamp(1, 365).to_string()
}

pub(super) fn is_entry_reference(kind: &str, slug: &str) -> bool {
    ENTRY_KINDS.contains(&kind) && is_safe_slug(slug)
}

pub(super) fn is_safe_slug(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 100
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        && !value.starts_with('-')
        && !value.ends_with('-')
        && !value.contains("--")
}
