use serde_json::{Map, Value};

/// Encodes a user-facing validation error as `i18n:<key>` for frontend translation.
pub fn err(key: &str) -> String {
    format!("i18n:{key}")
}

/// Encodes a parameterized validation error as `i18n:<key>|{json}`.
pub fn err_with(key: &str, params: Map<String, Value>) -> String {
    format!("i18n:{key}|{}", Value::Object(params))
}

pub fn param_str(key: &str, value: impl Into<String>) -> (String, Value) {
    (key.to_owned(), Value::String(value.into()))
}

pub fn param_u64(key: &str, value: u64) -> (String, Value) {
    (key.to_owned(), Value::Number(value.into()))
}

#[allow(dead_code)]
pub fn param_i64(key: &str, value: i64) -> (String, Value) {
    (key.to_owned(), Value::Number(value.into()))
}

#[allow(dead_code)]
pub fn param_f64(key: &str, value: f64) -> (String, Value) {
    (
        key.to_owned(),
        Value::Number(
            serde_json::Number::from_f64(value).unwrap_or_else(|| serde_json::Number::from(0)),
        ),
    )
}

pub fn params(entries: impl IntoIterator<Item = (String, Value)>) -> Map<String, Value> {
    entries.into_iter().collect()
}

/// Shorthand for errors carrying a single {{error}} param.
pub fn err_error(key: &str, error: impl std::fmt::Display) -> String {
    err_with(key, params([param_str("error", error.to_string())]))
}

