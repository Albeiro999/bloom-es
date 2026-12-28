//! The weather from MET Norway, for when Open-Meteo doesn't answer. It goes out
//! from here and not from the page because MET asks every program to say its name.
//! https://api.met.no/doc/TermsOfService
use std::time::{Duration, Instant};

const URL: &str = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
const USER_AGENT: &str = concat!(
    "BloomPlus/",
    env!("CARGO_PKG_VERSION"),
    " (+https://github.com/Albeiro999/bloom-es)"
);
const TIMEOUT: Duration = Duration::from_secs(10);
const FRESH_FOR: Duration = Duration::from_secs(30 * 60);
const MAX_PLACES: usize = 8;

struct Reading {
    place: (i32, i32),
    at: Instant,
    /// When MET last changed it: asking again with it costs them nothing.
    modified: Option<String>,
    body: String,
}

/// Held during a request, so several windows asking at once make a single one.
static READINGS: tokio::sync::Mutex<Vec<Reading>> = tokio::sync::Mutex::const_new(Vec::new());

/// The place in hundredths of a degree, about a kilometer: enough for the
/// weather, and less than an address.
fn rounded(lat: f64, lon: f64) -> Option<(i32, i32)> {
    let valid = (-90.0..=90.0).contains(&lat) && (-180.0..=180.0).contains(&lon);
    valid.then(|| ((lat * 100.0).round() as i32, (lon * 100.0).round() as i32))
}

fn url((lat, lon): (i32, i32)) -> String {
    let degrees = |hundredths: i32| f64::from(hundredths) / 100.0;
    format!("{URL}?lat={:.2}&lon={:.2}", degrees(lat), degrees(lon))
}

#[tauri::command]
pub async fn fetch_weather_met_norway(lat: f64, lon: f64) -> Result<String, String> {
    let place = rounded(lat, lon).ok_or("Invalid coordinates")?;
    let mut readings = READINGS.lock().await;
    let known = readings.iter().position(|reading| reading.place == place);
    if let Some(reading) = known.map(|index| &readings[index]) {
        if reading.at.elapsed() < FRESH_FOR {
            return Ok(reading.body.clone());
        }
    }

    // The updater installs it too, but only once it has looked for a version.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(TIMEOUT)
        .build()
        .map_err(|e| e.to_string())?;
    let mut request = client.get(url(place));
    if let Some(modified) = known.and_then(|index| readings[index].modified.as_ref()) {
        request = request.header("If-Modified-Since", modified);
    }
    let response = request.send().await.map_err(|e| e.to_string())?;
    if let (304, Some(index)) = (response.status().as_u16(), known) {
        readings[index].at = Instant::now();
        return Ok(readings[index].body.clone());
    }
    let response = response.error_for_status().map_err(|e| e.to_string())?;
    let modified = response
        .headers()
        .get("Last-Modified")
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    let body = response.text().await.map_err(|e| e.to_string())?;

    if let Some(index) = known {
        readings.remove(index);
    }
    if readings.len() >= MAX_PLACES {
        readings.remove(0);
    }
    readings.push(Reading {
        place,
        at: Instant::now(),
        modified,
        body: body.clone(),
    });
    Ok(body)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn places_are_rounded_to_a_kilometer() {
        assert_eq!(rounded(-16.4897, -68.1193), Some((-1649, -6812)));
        assert_eq!(rounded(-16.4901, -68.1201), Some((-1649, -6812)));
        assert_eq!(
            url((-1649, -6812)),
            "https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=-16.49&lon=-68.12"
        );
        assert!(url((-5, 7)).ends_with("?lat=-0.05&lon=0.07"));
    }

    #[test]
    fn places_that_are_not_on_earth_are_refused() {
        assert_eq!(rounded(91.0, 0.0), None);
        assert_eq!(rounded(0.0, -181.0), None);
        assert_eq!(rounded(f64::NAN, 0.0), None);
        assert_eq!(rounded(0.0, f64::INFINITY), None);
    }

    #[test]
    fn a_fresh_reading_is_not_asked_for_again() {
        // A place in the sea nobody else in the tests uses.
        let place = rounded(0.01, 0.01).unwrap();
        tauri::async_runtime::block_on(async {
            READINGS.lock().await.push(Reading {
                place,
                at: Instant::now(),
                modified: None,
                body: "{}".into(),
            });
            assert_eq!(fetch_weather_met_norway(0.012, 0.008).await.unwrap(), "{}");
        });
        assert!(USER_AGENT.starts_with("BloomPlus/"));
    }
}
