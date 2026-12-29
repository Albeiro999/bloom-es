//! Quick translator backend for Search (`tr <lang> <text>`, B-81).
//! Off unless `bloom-search-translate` is set to a supported provider.
//! Never follows redirects (to avoid leaking API keys) and bounds input/timeout.

use reqwest::redirect::Policy;
use serde_json::{json, Value};
use std::time::Duration;
use tauri::AppHandle;

const MAX_TEXT_CHARS: usize = 2000;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);

fn is_nearby_host(host: &str) -> bool {
    let lower = host.trim().to_ascii_lowercase();
    if lower == "localhost" || lower == "::1" || lower == "[::1]" || lower.ends_with(".local") {
        return true;
    }
    if let Ok(ip) = lower.parse::<std::net::IpAddr>() {
        return match ip {
            std::net::IpAddr::V4(v4) => v4.is_loopback() || v4.is_private(),
            std::net::IpAddr::V6(v6) => v6.is_loopback(),
        };
    }
    !lower.contains('.') && !lower.is_empty()
}

/// Validates that the configured endpoint is safe for the chosen provider.
pub fn validate_endpoint(provider: &str, raw_url: &str) -> Result<reqwest::Url, String> {
    let parsed = reqwest::Url::parse(raw_url.trim()).map_err(|_| "invalid url".to_string())?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("credentials in url are not allowed".to_string());
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| "missing host".to_string())?
        .to_ascii_lowercase();
    match provider {
        "deepl" => {
            if parsed.scheme() != "https"
                || (host != "api.deepl.com" && host != "api-free.deepl.com")
            {
                return Err("deepl endpoint not allowed".to_string());
            }
        }
        "libretranslate" | "ollama" => match parsed.scheme() {
            "https" => {}
            "http" if is_nearby_host(&host) => {}
            _ => return Err("insecure remote url not allowed".to_string()),
        },
        _ => return Err("unsupported provider".to_string()),
    }
    Ok(parsed)
}

fn parse_libretranslate(body: &Value) -> Result<String, String> {
    body.get("translatedText")
        .and_then(Value::as_str)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "empty translation".to_string())
}

fn parse_deepl(body: &Value) -> Result<String, String> {
    body.get("translations")
        .and_then(Value::as_array)
        .and_then(|arr| arr.first())
        .and_then(|item| item.get("text"))
        .and_then(Value::as_str)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "empty translation".to_string())
}

fn parse_ollama_model(body: &Value) -> Result<String, String> {
    body.get("models")
        .and_then(Value::as_array)
        .and_then(|arr| arr.first())
        .and_then(|item| item.get("name"))
        .and_then(Value::as_str)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "no ollama models installed".to_string())
}

fn parse_ollama_response(body: &Value) -> Result<String, String> {
    body.get("response")
        .and_then(Value::as_str)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "empty translation".to_string())
}

#[tauri::command]
pub async fn translate_text(
    app: AppHandle,
    provider: String,
    url: String,
    key: String,
    target: String,
    text: String,
) -> Result<String, String> {
    let configured = crate::utils::get_setting_str(&app, "bloom-search-translate")
        .unwrap_or_else(|| "off".to_string());
    if configured == "off" || configured != provider {
        return Err("translator disabled".to_string());
    }
    let clean_text = text.trim();
    if clean_text.is_empty() || clean_text.chars().count() > MAX_TEXT_CHARS {
        return Err("invalid text length".to_string());
    }
    let clean_target = target.trim();
    if clean_target.is_empty() || clean_target.len() > 64 {
        return Err("invalid target language".to_string());
    }

    let base = validate_endpoint(&provider, &url)?;
    let base_str = base.as_str().trim_end_matches('/');

    let client = reqwest::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .redirect(Policy::none())
        .build()
        .map_err(|e| e.to_string())?;

    match provider.as_str() {
        "libretranslate" => {
            let endpoint = format!("{base_str}/translate");
            let mut payload = json!({
                "q": clean_text,
                "source": "auto",
                "target": clean_target,
                "format": "text"
            });
            if !key.trim().is_empty() {
                payload["api_key"] = Value::String(key.trim().to_string());
            }
            let resp = client
                .post(endpoint)
                .json(&payload)
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !resp.status().is_success() {
                return Err(format!("HTTP {}", resp.status().as_u16()));
            }
            let body: Value = resp.json().await.map_err(|e| e.to_string())?;
            parse_libretranslate(&body)
        }
        "deepl" => {
            let api_key = key.trim();
            if api_key.is_empty() {
                return Err("missing api key".to_string());
            }
            let endpoint = format!("{base_str}/v2/translate");
            let payload = json!({
                "text": [clean_text],
                "target_lang": clean_target
            });
            let resp = client
                .post(endpoint)
                .header("Authorization", format!("DeepL-Auth-Key {api_key}"))
                .json(&payload)
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !resp.status().is_success() {
                return Err(format!("HTTP {}", resp.status().as_u16()));
            }
            let body: Value = resp.json().await.map_err(|e| e.to_string())?;
            parse_deepl(&body)
        }
        "ollama" => {
            let tags_resp = client
                .get(format!("{base_str}/api/tags"))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !tags_resp.status().is_success() {
                return Err(format!("HTTP {}", tags_resp.status().as_u16()));
            }
            let tags_body: Value = tags_resp.json().await.map_err(|e| e.to_string())?;
            let model = parse_ollama_model(&tags_body)?;
            let prompt = format!(
                "Translate the following text into {clean_target}. Return ONLY the translation, with no quotes or extra commentary:\n{clean_text}"
            );
            let payload = json!({
                "model": model,
                "prompt": prompt,
                "stream": false
            });
            let gen_resp = client
                .post(format!("{base_str}/api/generate"))
                .json(&payload)
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !gen_resp.status().is_success() {
                return Err(format!("HTTP {}", gen_resp.status().as_u16()));
            }
            let gen_body: Value = gen_resp.json().await.map_err(|e| e.to_string())?;
            parse_ollama_response(&gen_body)
        }
        _ => Err("unsupported provider".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deepl_only_allows_official_https_hosts() {
        assert!(validate_endpoint("deepl", "https://api-free.deepl.com").is_ok());
        assert!(validate_endpoint("deepl", "https://api.deepl.com").is_ok());
        assert!(validate_endpoint("deepl", "http://api-free.deepl.com").is_err());
        assert!(validate_endpoint("deepl", "https://evil.example.com").is_err());
    }

    #[test]
    fn local_providers_allow_https_or_lan_http() {
        assert!(validate_endpoint("ollama", "http://localhost:11434").is_ok());
        assert!(validate_endpoint("libretranslate", "http://192.168.1.50:5000").is_ok());
        assert!(validate_endpoint("libretranslate", "https://translate.example.org").is_ok());
        assert!(validate_endpoint("libretranslate", "http://translate.example.org").is_err());
        assert!(validate_endpoint("ollama", "http://user:pass@localhost:11434").is_err());
    }

    #[test]
    fn parsers_extract_trimmed_translations() {
        assert_eq!(
            parse_libretranslate(&json!({"translatedText": "  Hola  "})).unwrap(),
            "Hola"
        );
        assert_eq!(
            parse_deepl(&json!({"translations": [{"text": "Hello"}]})).unwrap(),
            "Hello"
        );
        assert_eq!(
            parse_ollama_model(&json!({"models": [{"name": "llama3:latest"}]})).unwrap(),
            "llama3:latest"
        );
        assert_eq!(
            parse_ollama_response(&json!({"response": "Bonjour\n"})).unwrap(),
            "Bonjour"
        );
    }
}
