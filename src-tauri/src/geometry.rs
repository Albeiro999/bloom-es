//! Where the Dock and the Island go, as the settings say. Whoever places their
//! windows, reserves their space or looks for the pointer has to agree.

use tauri::AppHandle;
use windows::Win32::Foundation::RECT;

use crate::utils::get_setting_str;

/// Between a floating Dock or Island and the edge of the screen, in CSS pixels.
/// The pages draw it with the same value.
const FLOATING_MARGIN: f64 = 8.0;
/// What the Dock's bar takes from the screen, in CSS pixels.
const DOCK_BAR: f64 = 56.0;

/// `(x, y, width, height)` in physical pixels.
type Bounds = (i32, i32, i32, i32);

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum DockSide {
    Bottom,
    Left,
    Right,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct DockPlace {
    pub(crate) side: DockSide,
    /// In CSS pixels; 0 when it touches the edge.
    pub(crate) margin: f64,
}

impl DockPlace {
    pub(crate) fn read(app: &AppHandle) -> Self {
        Self::from(
            get_setting_str(app, "bloom-dock-side").as_deref(),
            get_setting_str(app, "bloom-dock-shape").as_deref(),
        )
    }

    fn from(side: Option<&str>, shape: Option<&str>) -> Self {
        Self {
            side: match side {
                Some("left") => DockSide::Left,
                Some("right") => DockSide::Right,
                _ => DockSide::Bottom,
            },
            margin: if shape == Some("floating") {
                FLOATING_MARGIN
            } else {
                0.0
            },
        }
    }

    /// The window: all of its edge, and as deep as the menus and previews need.
    pub(crate) fn window(self, (x, y, width, height): Bounds, scale: f64) -> Bounds {
        let depth = crate::monitors::dock_window_height(scale) as i32;
        match self.side {
            DockSide::Bottom => {
                let depth = depth.min(height);
                (x, y + height - depth, width, depth)
            }
            DockSide::Left => (x, y, depth.min(width), height),
            DockSide::Right => {
                let depth = depth.min(width);
                (x + width - depth, y, depth, height)
            }
        }
    }

    /// The strip of the screen the bar takes, with its margin.
    pub(crate) fn strip(self, (x, y, width, height): Bounds, scale: f64) -> RECT {
        let depth = ((DOCK_BAR + self.margin) * scale) as i32;
        let mut strip = RECT {
            left: x,
            top: y,
            right: x + width,
            bottom: y + height,
        };
        match self.side {
            DockSide::Bottom => strip.top = strip.bottom - depth,
            DockSide::Left => strip.right = strip.left + depth,
            DockSide::Right => strip.left = strip.right - depth,
        }
        strip
    }

    /// Whether a window comes over the bar, which spans `bar` along its edge.
    /// Touching it by a few pixels does not count.
    pub(crate) fn is_reached(self, strip: RECT, bar: (i32, i32), window: RECT) -> bool {
        let (from, to, into) = match self.side {
            DockSide::Bottom => (window.left, window.right, window.bottom - strip.top),
            DockSide::Left => (window.top, window.bottom, strip.right - window.left),
            DockSide::Right => (window.top, window.bottom, window.right - strip.left),
        };
        from < bar.1 - 4 && to > bar.0 + 4 && into > 4
    }
}

/// `bloom-scale` times the Dock's own: both are its page zoom.
pub(crate) fn dock_scale(app: &AppHandle) -> f64 {
    crate::utils::get_bloom_scale(app)
        * dock_own_scale(get_setting_str(app, "bloom-dock-scale").as_deref())
}

fn dock_own_scale(value: Option<&str>) -> f64 {
    value
        .and_then(|value| value.trim().parse::<f64>().ok())
        .filter(|scale| scale.is_finite())
        .map_or(1.0, |scale| scale.clamp(0.5, 2.0))
}

/// What the Island leaves above it, in CSS pixels: the pill floats.
pub(crate) fn island_margin(app: &AppHandle) -> f64 {
    if get_setting_str(app, "bloom-notch-shape").as_deref() == Some("pill") {
        FLOATING_MARGIN
    } else {
        0.0
    }
}

/// Whether an Island that is always there keeps the windows below it.
pub(crate) fn island_reserves_space(app: &AppHandle) -> bool {
    get_setting_str(app, "bloom-notch-reserve-space").as_deref() != Some("false")
}

#[cfg(test)]
mod tests {
    use super::*;

    const MONITOR: Bounds = (-1920, 100, 1920, 1080);

    fn rect(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT {
            left,
            top,
            right,
            bottom,
        }
    }

    #[test]
    fn without_settings_the_dock_is_where_it_always_was() {
        let place = DockPlace::from(None, Some("docked"));
        assert_eq!(place, DockPlace::from(Some("top"), None));
        assert_eq!(place.window(MONITOR, 1.0), (-1920, 580, 1920, 600));
        assert_eq!(place.strip(MONITOR, 1.0), rect(-1920, 1124, 0, 1180));
        assert_eq!(dock_own_scale(None), 1.0);
    }

    #[test]
    fn a_side_dock_takes_its_edge_from_top_to_bottom() {
        let left = DockPlace::from(Some("left"), None);
        assert_eq!(left.window(MONITOR, 1.5), (-1920, 100, 900, 1080));
        assert_eq!(left.strip(MONITOR, 1.5), rect(-1920, 100, -1836, 1180));
        let right = DockPlace::from(Some("right"), Some("full-width"));
        assert_eq!(right.window(MONITOR, 1.0), (-600, 100, 600, 1080));
        assert_eq!(right.strip(MONITOR, 1.0), rect(-56, 100, 0, 1180));
        // Never wider than a small display.
        assert_eq!(right.window((0, 0, 800, 600), 2.0), (0, 0, 800, 600));
    }

    #[test]
    fn a_floating_dock_reserves_its_margin_too() {
        let floating = DockPlace::from(None, Some("floating"));
        assert_eq!(floating.strip(MONITOR, 1.0).top, 1180 - 64);
        assert_eq!(floating.window(MONITOR, 1.0), (-1920, 580, 1920, 600));
    }

    #[test]
    fn a_window_reaches_the_dock_from_any_side() {
        let screen = (0, 0, 1920, 1080);
        let reaches = |side: &str, bar, window| {
            let place = DockPlace::from(Some(side), None);
            place.is_reached(place.strip(screen, 1.0), bar, window)
        };
        let bar = (600, 1300);
        assert!(reaches("bottom", bar, rect(0, 0, 900, 1060)));
        assert!(!reaches("bottom", bar, rect(0, 0, 900, 1024)));
        assert!(!reaches("bottom", bar, rect(0, 0, 602, 1080)));
        // The Run dialog, next to a dock drawn in as a small pill.
        assert!(!reaches("bottom", (935, 985), rect(12, 700, 620, 1070)));
        let bar = (300, 700);
        assert!(reaches("left", bar, rect(20, 0, 900, 500)));
        assert!(!reaches("left", bar, rect(56, 0, 900, 500)));
        assert!(!reaches("left", bar, rect(0, 700, 900, 1080)));
        assert!(reaches("right", bar, rect(900, 0, 1900, 500)));
        assert!(!reaches("right", bar, rect(900, 0, 1864, 500)));
    }

    #[test]
    fn the_scale_of_the_dock_stays_within_reason() {
        assert_eq!(dock_own_scale(Some("1.25")), 1.25);
        assert_eq!(dock_own_scale(Some("9")), 2.0);
        assert_eq!(dock_own_scale(Some("-1")), 0.5);
        for unknown in ["", "NaN", "big"] {
            assert_eq!(dock_own_scale(Some(unknown)), 1.0);
        }
    }
}
