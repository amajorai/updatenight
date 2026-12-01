use serde_json::Value;

use super::NEWS_PAGE_SIZE;

pub(super) fn search_ui_response(body: &str, query: &str) -> String {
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

pub(super) fn paginated_news_response(body: &str, offset: u32, limit: u32) -> String {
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
