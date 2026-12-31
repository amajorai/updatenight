use super::{CATEGORIES, ENTRY_KINDS, OLD_CATEGORIES};

const SEARCH_TEXT_MAX: usize = 500;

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

/// A category by its slug, its name ("Developer Tools") or its old slug.
pub(super) fn is_category(value: &str) -> bool {
    let slug = value.trim().to_lowercase().replace(' ', "-");
    CATEGORIES.contains(&slug.as_str()) || OLD_CATEGORIES.contains(&slug.as_str())
}

/// The search text the API takes: 1 to 500 characters, counted as UTF-16 units
/// like the API does. Bytes would refuse Chinese text at 167 characters.
pub(super) fn is_search_text(value: &str) -> bool {
    !value.trim().is_empty() && value.encode_utf16().count() <= SEARCH_TEXT_MAX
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

/// A builder profile handle: 3 to 24 of a-z, 0-9, "_" and "-", starting and
/// ending with a letter or digit.
pub(super) fn is_safe_handle(value: &str) -> bool {
    let bytes = value.as_bytes();
    let edge = |byte: &u8| byte.is_ascii_lowercase() || byte.is_ascii_digit();
    (3..=24).contains(&bytes.len())
        && bytes.first().is_some_and(edge)
        && bytes.last().is_some_and(edge)
        && bytes
            .iter()
            .all(|byte| edge(byte) || *byte == b'_' || *byte == b'-')
}
