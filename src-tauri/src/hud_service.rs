//! Placement of the volume and brightness HUDs and which of them an edge
//! hover opens. Pure logic, so the mouse hook can read one consistent
//! snapshot and the rules can be unit tested.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU8, Ordering};

const VOLUME_POSITION_KEY: &str = "bloom-volume-overlay-position";
const BRIGHTNESS_POSITION_KEY: &str = "bloom-brightness-overlay-position";
const VOLUME_OVERLAY_KEY: &str = "bloom-volume-overlay-enabled";
const BRIGHTNESS_OVERLAY_KEY: &str = "bloom-brightness-overlay-enabled";
const VOLUME_EDGE_KEY: &str = "bloom-volume-edge-enabled";
const BRIGHTNESS_EDGE_KEY: &str = "bloom-brightness-edge-enabled";

/// Width of the band at a screen edge that counts as hovering it, in
/// physical pixels.
pub(crate) const EDGE_BAND_PX: i32 = 8;
/// A HUD card's size in CSS px before scaling; matches `HUD_CARD_WIDTH`
/// and `HUD_CARD_HEIGHT` in hudSide.ts.
pub(crate) const CARD_WIDTH: f64 = 42.0;
pub(crate) const CARD_HEIGHT: f64 = 196.0;
/// Space between the two cards when they share an edge, in CSS px before
/// scaling; matches `HUD_STACK_GAP` in hudSide.ts. At least two flares,
/// so the flare below the top card and the one above the bottom card
/// don't overlap.
pub(crate) const STACK_GAP: f64 = 32.0;
/// How far an `EdgeSurface` flare reaches past its card along the edge
/// (the 13 px in components/EdgeSurface.css), before scaling; matches
/// `HUD_FLARE` in hudSide.ts.
pub(crate) const FLARE: f64 = 13.0;
const _: () = assert!(STACK_GAP >= FLARE * 2.0);
/// Height of the stacked pair, gap included, before scaling.
pub(crate) const STACK_HEIGHT: f64 = CARD_HEIGHT * 2.0 + STACK_GAP;
/// The strip of the display the cards can use, before scaling: the open
/// mixer is 216 wide, and the stacked pair 472 high with its shadows.
const BAND_WIDTH: f64 = 320.0;
const BAND_HEIGHT: f64 = 520.0;
/// Everything the stacked pair draws along the edge: both cards, the
/// gap, and the outer flares above the top card and below the bottom
/// one, before scaling. Matches `HUD_STACK_EXTENT` in hudSide.ts.
pub(crate) const STACK_EXTENT: f64 = STACK_HEIGHT + FLARE * 2.0;
/// How far each stacked card sits from the monitor's vertical centre,
/// before scaling.
pub(crate) const STACK_OFFSET: f64 = (CARD_HEIGHT + STACK_GAP) / 2.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum HudSide {
    Left,
    Right,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Hud {
    Volume,
    Brightness,
}

impl Hud {
    /// The event the overlay listens to for this HUD's edge hover.
    pub(crate) fn hover_event(self) -> &'static str {
        match self {
            Hud::Volume => "volume-edge-hover",
            Hud::Brightness => "brightness-edge-hover",
        }
    }
}

/// `"left"` or `"right"`; anything else, including a missing value, is
/// the HUD's default side.
pub(crate) fn parse_side(value: Option<&str>, default: HudSide) -> HudSide {
    match value {
        Some("left") => HudSide::Left,
        Some("right") => HudSide::Right,
        _ => default,
    }
}

/// What the mouse hook needs to know about the HUDs, small enough to be
/// published as one `AtomicU8`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct HudConfig {
    pub volume_side: HudSide,
    pub brightness_side: HudSide,
    pub volume_overlay: bool,
    pub brightness_overlay: bool,
    pub volume_edge: bool,
    pub brightness_edge: bool,
}

const VOLUME_RIGHT_BIT: u8 = 1 << 0;
const BRIGHTNESS_RIGHT_BIT: u8 = 1 << 1;
const VOLUME_OVERLAY_BIT: u8 = 1 << 2;
const BRIGHTNESS_OVERLAY_BIT: u8 = 1 << 3;
const VOLUME_EDGE_BIT: u8 = 1 << 4;
const BRIGHTNESS_EDGE_BIT: u8 = 1 << 5;

impl HudConfig {
    /// Volume on the left, brightness on the right, everything enabled:
    /// Bloom's layout before the HUD positions were configurable.
    pub(crate) const DEFAULT: HudConfig = HudConfig {
        volume_side: HudSide::Left,
        brightness_side: HudSide::Right,
        volume_overlay: true,
        brightness_overlay: true,
        volume_edge: true,
        brightness_edge: true,
    };

    /// Reads the HUD settings. A flag is on when missing and off when it
    /// is the string `"false"`, as `overlay_enabled` reads it; a JSON
    /// boolean (a hand edit) is taken at its value, as the frontend reads
    /// it. An invalid position falls back to the default side.
    pub(crate) fn from_settings(settings: &HashMap<String, serde_json::Value>) -> HudConfig {
        let text = |key: &str| settings.get(key).and_then(serde_json::Value::as_str);
        let enabled = |key: &str| match settings.get(key) {
            Some(serde_json::Value::Bool(value)) => *value,
            Some(value) => value.as_str() != Some("false"),
            None => true,
        };
        HudConfig {
            volume_side: parse_side(text(VOLUME_POSITION_KEY), Self::DEFAULT.volume_side),
            brightness_side: parse_side(
                text(BRIGHTNESS_POSITION_KEY),
                Self::DEFAULT.brightness_side,
            ),
            volume_overlay: enabled(VOLUME_OVERLAY_KEY),
            brightness_overlay: enabled(BRIGHTNESS_OVERLAY_KEY),
            volume_edge: enabled(VOLUME_EDGE_KEY),
            brightness_edge: enabled(BRIGHTNESS_EDGE_KEY),
        }
    }

    pub(crate) const fn to_bits(self) -> u8 {
        let mut bits = 0;
        if matches!(self.volume_side, HudSide::Right) {
            bits |= VOLUME_RIGHT_BIT;
        }
        if matches!(self.brightness_side, HudSide::Right) {
            bits |= BRIGHTNESS_RIGHT_BIT;
        }
        if self.volume_overlay {
            bits |= VOLUME_OVERLAY_BIT;
        }
        if self.brightness_overlay {
            bits |= BRIGHTNESS_OVERLAY_BIT;
        }
        if self.volume_edge {
            bits |= VOLUME_EDGE_BIT;
        }
        if self.brightness_edge {
            bits |= BRIGHTNESS_EDGE_BIT;
        }
        bits
    }

    /// The inverse of `to_bits`; unused high bits are ignored.
    pub(crate) const fn from_bits(bits: u8) -> HudConfig {
        HudConfig {
            volume_side: if bits & VOLUME_RIGHT_BIT != 0 {
                HudSide::Right
            } else {
                HudSide::Left
            },
            brightness_side: if bits & BRIGHTNESS_RIGHT_BIT != 0 {
                HudSide::Right
            } else {
                HudSide::Left
            },
            volume_overlay: bits & VOLUME_OVERLAY_BIT != 0,
            brightness_overlay: bits & BRIGHTNESS_OVERLAY_BIT != 0,
            volume_edge: bits & VOLUME_EDGE_BIT != 0,
            brightness_edge: bits & BRIGHTNESS_EDGE_BIT != 0,
        }
    }

    pub(crate) fn side(self, hud: Hud) -> HudSide {
        match hud {
            Hud::Volume => self.volume_side,
            Hud::Brightness => self.brightness_side,
        }
    }

    /// Whether `hud`'s own overlay is on. An off HUD draws no card.
    pub(crate) fn overlay_on(self, hud: Hud) -> bool {
        match hud {
            Hud::Volume => self.volume_overlay,
            Hud::Brightness => self.brightness_overlay,
        }
    }

    /// A HUD can claim its edge only while both its overlay and its edge
    /// hover are on.
    pub(crate) fn edge_trigger(self, hud: Hud) -> bool {
        match hud {
            Hud::Volume => self.volume_overlay && self.volume_edge,
            Hud::Brightness => self.brightness_overlay && self.brightness_edge,
        }
    }

    /// The HUD a hover at `edge` opens. When both HUDs sit on that edge
    /// and both can claim it, volume wins.
    pub(crate) fn edge_owner(self, edge: HudSide) -> Option<Hud> {
        [Hud::Volume, Hud::Brightness]
            .into_iter()
            .find(|&hud| self.side(hud) == edge && self.edge_trigger(hud))
    }
}

/// The config the mouse hook reads, published by `publish_hud_config`.
/// Starts as the default layout, which is also what missing settings mean.
static CONFIG: AtomicU8 = AtomicU8::new(HudConfig::DEFAULT.to_bits());

/// Stores `config` in `cell` with one atomic swap, so a reader sees the
/// whole old or the whole new config, never a mix. Returns whether it
/// changed. Relaxed is enough: the byte is the entire message.
pub(crate) fn store_config(cell: &AtomicU8, config: HudConfig) -> bool {
    let bits = config.to_bits();
    cell.swap(bits, Ordering::Relaxed) != bits
}

pub(crate) fn load_config(cell: &AtomicU8) -> HudConfig {
    HudConfig::from_bits(cell.load(Ordering::Relaxed))
}

/// Publishes `config` for the mouse hook; returns whether it changed.
pub(crate) fn publish(config: HudConfig) -> bool {
    store_config(&CONFIG, config)
}

/// The last published config. Lock-free and allocation-free.
pub(crate) fn current() -> HudConfig {
    load_config(&CONFIG)
}

/// Physical monitor bounds `(x, y, width, height)` in virtual-desktop
/// coordinates.
pub(crate) type MonitorRect = (i32, i32, i32, i32);

/// Where the lying capsule goes, in the middle of the top or bottom edge.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum CapsuleEdge {
    Top,
    Bottom,
}

/// From `bloom-hud-layout` and `bloom-hud-edge`; none for the other shapes.
pub(crate) fn capsule(layout: Option<&str>, edge: Option<&str>) -> Option<CapsuleEdge> {
    (layout == Some("horizontal-pill")).then_some(if edge == Some("top") {
        CapsuleEdge::Top
    } else {
        CapsuleEdge::Bottom
    })
}

/// Whether the cursor is in the `EDGE_BAND_PX` band at `side` of the
/// monitor. It is the band `in_monitor_edge_band` uses for the top and
/// bottom edges: it stops at the monitor's far edge, so a cursor on a
/// neighbouring monitor doesn't count as being at the edge.
pub(crate) fn at_side_edge(cursor: (i32, i32), monitor: MonitorRect, side: HudSide) -> bool {
    let edge = match side {
        HudSide::Left => crate::services::ScreenEdge::Left,
        HudSide::Right => crate::services::ScreenEdge::Right,
    };
    crate::services::in_monitor_edge_band(cursor.0, cursor.1, monitor, edge, EDGE_BAND_PX)
}

/// The physical rect `(x, y, width, height)` of a collapsed HUD card at
/// `side`, vertically centred. `scale` is the webview scale times
/// `bloom-scale`. Same rounding as the mouse hook's original inline maths.
pub(crate) fn hud_card_rect(
    side: HudSide,
    monitor: MonitorRect,
    scale: f64,
) -> (i32, i32, i32, i32) {
    let (mon_x, mon_y, mon_w, mon_h) = monitor;
    let width = (CARD_WIDTH * scale) as i32;
    let height = (CARD_HEIGHT * scale) as i32;
    let x = match side {
        HudSide::Left => mon_x,
        HudSide::Right => mon_x + mon_w - width,
    };
    let y = mon_y + (mon_h / 2) - (height / 2);
    (x, y, width, height)
}

/// The part of the display the overlay window takes while it only has the
/// HUDs to show, at the same middle height as the display, where the cards
/// are. From side to side when each HUD has its own edge.
pub(crate) fn band(
    config: HudConfig,
    capsule: Option<CapsuleEdge>,
    monitor: MonitorRect,
    scale: f64,
) -> MonitorRect {
    if !scale.is_finite() || scale <= 0.0 {
        return monitor;
    }
    let (x, y, full_width, full_height) = monitor;
    let height = ((BAND_HEIGHT * scale).ceil() as i32).min(full_height);
    match capsule {
        Some(CapsuleEdge::Top) => return (x, y, full_width, height),
        Some(CapsuleEdge::Bottom) => {
            return (x, y + full_height - height, full_width, height);
        }
        None => {}
    }
    let width = if config.volume_side == config.brightness_side {
        ((BAND_WIDTH * scale).ceil() as i32).min(full_width)
    } else {
        full_width
    };
    let x = match config.volume_side {
        HudSide::Left => x,
        HudSide::Right => x + full_width - width,
    };
    (x, y + (full_height - height) / 2, width, height)
}

/// Whether the stacked pair, flares included, fits a monitor
/// `physical_height` device pixels tall, at `scale` device pixels per CSS
/// px before `bloom-scale` (the overlay's webview scale times
/// `bloom-scale`, multiplied in that order). The pair needs
/// `ceil(STACK_EXTENT * scale)` whole rows: a partly covered row is still
/// covered. A non-positive height, or a non-finite or non-positive scale,
/// doesn't fit, so a bad value falls back to the centred layout.
///
/// Matches `hudStackFits` in hudSide.ts step for step: the same IEEE-754
/// double multiplication and ceiling, compared with the same integer
/// height, so both make the same decision from the same inputs.
pub(crate) fn stack_fits(physical_height: i32, scale: f64) -> bool {
    physical_height > 0
        && scale.is_finite()
        && scale > 0.0
        && (STACK_EXTENT * scale).ceil() <= f64::from(physical_height)
}

/// Whether the HUDs stack: both on one edge, and the pair fits
/// (`stack_fits`, which takes the same physical height and scale). The
/// overlay's `hudLayout` in hudSide.ts calls this layout `"stacked"`.
pub(crate) fn stacked(config: HudConfig, physical_height: i32, scale: f64) -> bool {
    config.volume_side == config.brightness_side && stack_fits(physical_height, scale)
}

/// A HUD's vertical offset from the monitor's centre, in CSS px before
/// scaling. Stacked (`stacked`), the pair is centred as a group: volume
/// in the upper slot, brightness in the lower one, whether or not the
/// other HUD is showing. Otherwise both stay centred. Matches
/// `hudSlotOffsets` in hudSide.ts.
pub(crate) fn slot_offset(config: HudConfig, hud: Hud, physical_height: i32, scale: f64) -> f64 {
    if !stacked(config, physical_height, scale) {
        return 0.0;
    }
    match hud {
        Hud::Volume => -STACK_OFFSET,
        Hud::Brightness => STACK_OFFSET,
    }
}

/// The physical rect `(x, y, width, height)` of `hud`'s collapsed card in
/// its slot: `hud_card_rect` moved by `slot_offset`, so with a zero
/// offset it is exactly `hud_card_rect`. The offset is only non-zero when
/// the pair fits the monitor, so it is bounded by the monitor's height;
/// the move saturates regardless.
pub(crate) fn hud_slot_rect(
    config: HudConfig,
    hud: Hud,
    monitor: MonitorRect,
    scale: f64,
) -> (i32, i32, i32, i32) {
    let (x, y, width, height) = hud_card_rect(config.side(hud), monitor, scale);
    let offset = slot_offset(config, hud, monitor.3, scale) * scale;
    // `as` saturates a float that is out of range for i32.
    (x, y.saturating_add(offset.round() as i32), width, height)
}

/// Whether the cursor is over `hud`'s collapsed card in its slot
/// (`hud_slot_rect`), edges included.
pub(crate) fn over_card(
    config: HudConfig,
    hud: Hud,
    cursor: (i32, i32),
    monitor: MonitorRect,
    scale: f64,
) -> bool {
    rect_contains(hud_slot_rect(config, hud, monitor, scale), cursor)
}

/// Whether a pointer at `y` is level with `hud`'s card, or nearly.
pub(crate) fn beside_card(
    config: HudConfig,
    hud: Hud,
    y: i32,
    monitor: MonitorRect,
    scale: f64,
) -> bool {
    let (_, top, _, height) = hud_slot_rect(config, hud, monitor, scale);
    let margin = (40.0 * scale) as i32;
    y >= top.saturating_sub(margin) && y <= top.saturating_add(height).saturating_add(margin)
}

/// Whether the cursor is over either HUD's card, each in its slot: the
/// overlay areas that take mouse input. On opposite edges these are the
/// centred card at each edge, as before; on a shared edge they are the
/// two stacked slots on that edge, or the one centred card there when
/// the pair doesn't fit. A HUD whose overlay is off has no card, so it
/// takes no input.
pub(crate) fn over_any_card(
    config: HudConfig,
    cursor: (i32, i32),
    monitor: MonitorRect,
    scale: f64,
) -> bool {
    [Hud::Volume, Hud::Brightness]
        .into_iter()
        .any(|hud| config.overlay_on(hud) && over_card(config, hud, cursor, monitor, scale))
}

/// Whether the cursor is at the edge each HUD claims (`edge_claims`), as
/// `(volume, brightness)`. A HUD that doesn't claim its edge never hits.
pub(crate) fn edge_hits(
    config: HudConfig,
    cursor: (i32, i32),
    monitor: MonitorRect,
    stacked: bool,
) -> (bool, bool) {
    let hit = |hud: Hud| {
        let side = config.side(hud);
        edge_claims(config, hud, stacked) && at_side_edge(cursor, monitor, side)
    };
    (hit(Hud::Volume), hit(Hud::Brightness))
}

/// Whether `hud` takes hovers at its edge. Stacked (`stacked`), the two
/// cards sit apart on the shared edge, so every HUD that can claim it
/// (`HudConfig::edge_trigger`) does, and one hover opens both.
/// Otherwise each edge has one owner (`HudConfig::edge_owner`): on a
/// shared edge without room to stack, volume first. On opposite edges
/// the two rules agree.
pub(crate) fn edge_claims(config: HudConfig, hud: Hud, stacked: bool) -> bool {
    if stacked {
        config.edge_trigger(hud)
    } else {
        config.edge_owner(config.side(hud)) == Some(hud)
    }
}

/// Whether the cursor left the open mixer: it is off it and not at the
/// volume HUD's edge either. Without a monitor, only the mixer counts.
pub(crate) fn left_the_mixer(
    config: HudConfig,
    mixer: (i32, i32, i32, i32),
    cursor: (i32, i32),
    monitor: Option<MonitorRect>,
) -> bool {
    !rect_contains(mixer, cursor)
        && !monitor.is_some_and(|monitor| at_side_edge(cursor, monitor, config.volume_side))
}

/// A stored hover state: -1 is not yet reported, then 0 or 1.
pub(crate) fn reported(state: i32) -> Option<bool> {
    match state {
        0 => Some(false),
        1 => Some(true),
        _ => None,
    }
}

/// Whether the mouse hook keeps `hud`'s edge hover alive this frame: the
/// cursor is at the edge that HUD claims (`at_edge`), or its hover is
/// already going (`hovering`) and the cursor is on that HUD's own card in
/// its slot (`over_own_card`). A card reaches past the edge band, so
/// pausing on it, for a slider or the mixer button, mustn't let the hover
/// expire and the HUD hide mid-click. The open volume mixer (`in_mixer`)
/// keeps only the volume hover. Each HUD is decided alone, so the cursor
/// on one card never holds the other.
pub(crate) fn keeps_hover(
    hud: Hud,
    at_edge: bool,
    hovering: bool,
    over_own_card: bool,
    in_mixer: bool,
) -> bool {
    at_edge || (hovering && over_own_card) || (hud == Hud::Volume && in_mixer)
}

/// Whether `point` is inside `rect`, edges included. Saturating, so an
/// extreme `bloom-scale` can't overflow the far edge.
pub(crate) fn rect_contains(rect: (i32, i32, i32, i32), point: (i32, i32)) -> bool {
    let (x, y, width, height) = rect;
    point.0 >= x
        && point.0 <= x.saturating_add(width)
        && point.1 >= y
        && point.1 <= y.saturating_add(height)
}

/// The hover events to emit when the HUDs' hover state goes from
/// `previous` to `next`, as `(volume, brightness)`. `None` means not yet
/// reported, so the first frame always reports. Ended hovers come first:
/// an end that followed a start would hide the HUD that just took over.
pub(crate) fn ordered_hover_transitions(
    previous: (Option<bool>, Option<bool>),
    next: (bool, bool),
) -> [Option<(Hud, bool)>; 2] {
    let changes = [
        (Hud::Volume, previous.0, next.0),
        (Hud::Brightness, previous.1, next.1),
    ]
    .map(|(hud, before, now)| (before != Some(now)).then_some((hud, now)));
    let mut ordered = [None, None];
    let ended = changes.iter().flatten().filter(|(_, hovered)| !hovered);
    let started = changes.iter().flatten().filter(|(_, hovered)| *hovered);
    for (slot, change) in ordered.iter_mut().zip(ended.chain(started)) {
        *slot = Some(*change);
    }
    ordered
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn settings(pairs: &[(&str, serde_json::Value)]) -> HashMap<String, serde_json::Value> {
        pairs
            .iter()
            .map(|(key, value)| (key.to_string(), value.clone()))
            .collect()
    }

    fn every_config() -> impl Iterator<Item = HudConfig> {
        (0u8..64).map(HudConfig::from_bits)
    }

    #[test]
    fn side_parsing_accepts_only_left_and_right() {
        assert_eq!(parse_side(Some("left"), HudSide::Right), HudSide::Left);
        assert_eq!(parse_side(Some("right"), HudSide::Left), HudSide::Right);
        for invalid in [None, Some(""), Some("top"), Some("Left"), Some(" right")] {
            assert_eq!(parse_side(invalid, HudSide::Left), HudSide::Left);
            assert_eq!(parse_side(invalid, HudSide::Right), HudSide::Right);
        }
    }

    #[test]
    fn missing_settings_keep_the_original_layout() {
        let config = HudConfig::from_settings(&HashMap::new());
        assert_eq!(config, HudConfig::DEFAULT);
        assert_eq!(config.volume_side, HudSide::Left);
        assert_eq!(config.brightness_side, HudSide::Right);
        assert!(config.edge_trigger(Hud::Volume));
        assert!(config.edge_trigger(Hud::Brightness));
    }

    #[test]
    fn well_formed_settings_are_read() {
        let config = HudConfig::from_settings(&settings(&[
            (VOLUME_POSITION_KEY, json!("right")),
            (BRIGHTNESS_POSITION_KEY, json!("left")),
            (VOLUME_OVERLAY_KEY, json!("false")),
            (BRIGHTNESS_OVERLAY_KEY, json!("true")),
            (VOLUME_EDGE_KEY, json!("true")),
            (BRIGHTNESS_EDGE_KEY, json!("false")),
        ]));
        assert_eq!(
            config,
            HudConfig {
                volume_side: HudSide::Right,
                brightness_side: HudSide::Left,
                volume_overlay: false,
                brightness_overlay: true,
                volume_edge: true,
                brightness_edge: false,
            }
        );
    }

    #[test]
    fn invalid_settings_fall_back_to_defaults() {
        let config = HudConfig::from_settings(&settings(&[
            (VOLUME_POSITION_KEY, json!("top")),
            (BRIGHTNESS_POSITION_KEY, json!("")),
            // A string other than "false" leaves a flag on, as
            // `overlay_enabled` reads it; so do other non-boolean values.
            (VOLUME_OVERLAY_KEY, json!("no")),
            (VOLUME_EDGE_KEY, json!("")),
            (BRIGHTNESS_OVERLAY_KEY, json!(0)),
            (BRIGHTNESS_EDGE_KEY, serde_json::Value::Null),
        ]));
        assert_eq!(config, HudConfig::DEFAULT);
    }

    #[test]
    fn json_booleans_are_taken_at_their_value() {
        let off = HudConfig::from_settings(&settings(&[
            (VOLUME_OVERLAY_KEY, json!(false)),
            (BRIGHTNESS_OVERLAY_KEY, json!(false)),
            (VOLUME_EDGE_KEY, json!(false)),
            (BRIGHTNESS_EDGE_KEY, json!(false)),
        ]));
        assert!(!off.volume_overlay && !off.brightness_overlay);
        assert!(!off.volume_edge && !off.brightness_edge);
        let on = HudConfig::from_settings(&settings(&[
            (VOLUME_OVERLAY_KEY, json!(true)),
            (BRIGHTNESS_OVERLAY_KEY, json!(true)),
            (VOLUME_EDGE_KEY, json!(true)),
            (BRIGHTNESS_EDGE_KEY, json!(true)),
        ]));
        assert_eq!(on, HudConfig::DEFAULT);
    }

    #[test]
    fn config_round_trips_through_its_bits() {
        for bits in 0u8..64 {
            assert_eq!(HudConfig::from_bits(bits).to_bits(), bits);
        }
        assert_eq!(
            HudConfig::from_bits(HudConfig::DEFAULT.to_bits()),
            HudConfig::DEFAULT
        );
        // Unused high bits don't change the decoded config.
        assert_eq!(
            HudConfig::from_bits(0b1100_0000 | 0b10_1010),
            HudConfig::from_bits(0b10_1010)
        );
    }

    fn config(
        volume: HudSide,
        brightness: HudSide,
        volume_on: bool,
        brightness_on: bool,
    ) -> HudConfig {
        HudConfig {
            volume_side: volume,
            brightness_side: brightness,
            volume_overlay: true,
            brightness_overlay: true,
            volume_edge: volume_on,
            brightness_edge: brightness_on,
        }
    }

    #[test]
    fn opposite_sides_each_own_their_edge() {
        let original = config(HudSide::Left, HudSide::Right, true, true);
        assert_eq!(original.edge_owner(HudSide::Left), Some(Hud::Volume));
        assert_eq!(original.edge_owner(HudSide::Right), Some(Hud::Brightness));
        let swapped = config(HudSide::Right, HudSide::Left, true, true);
        assert_eq!(swapped.edge_owner(HudSide::Left), Some(Hud::Brightness));
        assert_eq!(swapped.edge_owner(HudSide::Right), Some(Hud::Volume));
    }

    #[test]
    fn a_shared_edge_goes_to_volume_first() {
        for side in [HudSide::Left, HudSide::Right] {
            let other = if side == HudSide::Left {
                HudSide::Right
            } else {
                HudSide::Left
            };
            let both = config(side, side, true, true);
            assert_eq!(both.edge_owner(side), Some(Hud::Volume));
            assert_eq!(both.edge_owner(other), None);
            let volume_off = config(side, side, false, true);
            assert_eq!(volume_off.edge_owner(side), Some(Hud::Brightness));
            let brightness_off = config(side, side, true, false);
            assert_eq!(brightness_off.edge_owner(side), Some(Hud::Volume));
            let neither = config(side, side, false, false);
            assert_eq!(neither.edge_owner(side), None);
        }
    }

    #[test]
    fn a_disabled_overlay_cannot_claim_an_edge() {
        let mut shared = config(HudSide::Left, HudSide::Left, true, true);
        shared.volume_overlay = false;
        assert_eq!(shared.edge_owner(HudSide::Left), Some(Hud::Brightness));
        shared.brightness_overlay = false;
        assert_eq!(shared.edge_owner(HudSide::Left), None);
    }

    #[test]
    fn edge_ownership_holds_for_every_config() {
        for config in every_config() {
            for edge in [HudSide::Left, HudSide::Right] {
                let owner = config.edge_owner(edge);
                if let Some(hud) = owner {
                    assert_eq!(config.side(hud), edge, "{config:?} {edge:?}");
                    assert!(config.edge_trigger(hud), "{config:?} {edge:?}");
                }
                let volume_can = config.volume_side == edge && config.edge_trigger(Hud::Volume);
                let brightness_can =
                    config.brightness_side == edge && config.edge_trigger(Hud::Brightness);
                let expected = if volume_can {
                    Some(Hud::Volume)
                } else if brightness_can {
                    Some(Hud::Brightness)
                } else {
                    None
                };
                assert_eq!(owner, expected, "{config:?} {edge:?}");
            }
        }
    }

    #[test]
    fn edge_bands_match_the_side() {
        let monitor = (0, 0, 1920, 1080);
        assert!(at_side_edge((0, 540), monitor, HudSide::Left));
        assert!(at_side_edge((8, 540), monitor, HudSide::Left));
        assert!(!at_side_edge((9, 540), monitor, HudSide::Left));
        assert!(at_side_edge((1912, 540), monitor, HudSide::Right));
        assert!(at_side_edge((1919, 540), monitor, HudSide::Right));
        assert!(!at_side_edge((1911, 540), monitor, HudSide::Right));
        assert!(!at_side_edge((1919, 540), monitor, HudSide::Left));
        assert!(!at_side_edge((0, 540), monitor, HudSide::Right));
        // Vertically limited to the monitor's own rows.
        assert!(at_side_edge((0, 0), monitor, HudSide::Left));
        assert!(at_side_edge((0, 1079), monitor, HudSide::Left));
        assert!(!at_side_edge((0, 1080), monitor, HudSide::Left));
        assert!(!at_side_edge((0, -1), monitor, HudSide::Left));
        assert!(at_side_edge((1919, 0), monitor, HudSide::Right));
        assert!(at_side_edge((1919, 1079), monitor, HudSide::Right));
        assert!(!at_side_edge((1919, 1080), monitor, HudSide::Right));
        assert!(!at_side_edge((1919, -1), monitor, HudSide::Right));
    }

    #[test]
    fn edge_bands_stop_at_the_monitor_edge() {
        let monitor = (0, 0, 1920, 1080);
        // The column past the far edge belongs to the neighbouring monitor.
        assert!(at_side_edge((0, 540), monitor, HudSide::Left));
        assert!(!at_side_edge((-1, 540), monitor, HudSide::Left));
        assert!(at_side_edge((1919, 540), monitor, HudSide::Right));
        assert!(!at_side_edge((1920, 540), monitor, HudSide::Right));
        assert!(!at_side_edge((1921, 540), monitor, HudSide::Right));
    }

    #[test]
    fn neighbouring_monitors_are_not_the_primary_edge() {
        let primary = (0, 0, 1920, 1080);
        // A monitor to the left of the primary, x in -1920..0.
        for x in [-1920, -960, -9, -1] {
            assert!(!at_side_edge((x, 540), primary, HudSide::Left), "x={x}");
            assert!(!at_side_edge((x, 540), primary, HudSide::Right), "x={x}");
        }
        // A monitor to the right of the primary, x in 1920..3840.
        for x in [1921, 1928, 2880, 3839] {
            assert!(!at_side_edge((x, 540), primary, HudSide::Right), "x={x}");
            assert!(!at_side_edge((x, 540), primary, HudSide::Left), "x={x}");
        }
    }

    #[test]
    fn edge_bands_work_with_negative_virtual_desktop_coordinates() {
        // A primary monitor left of and above the virtual-desktop origin.
        let monitor = (-1920, -200, 1920, 1080);
        assert!(at_side_edge((-1920, 300), monitor, HudSide::Left));
        assert!(at_side_edge((-1912, 300), monitor, HudSide::Left));
        assert!(!at_side_edge((-1911, 300), monitor, HudSide::Left));
        assert!(!at_side_edge((-1921, 300), monitor, HudSide::Left));
        assert!(at_side_edge((-8, 300), monitor, HudSide::Right));
        assert!(at_side_edge((-1, 300), monitor, HudSide::Right));
        assert!(!at_side_edge((-9, 300), monitor, HudSide::Right));
        // The monitor at the origin to its right is not its right edge.
        assert!(!at_side_edge((0, 300), monitor, HudSide::Right));
        assert!(!at_side_edge((1, 300), monitor, HudSide::Right));
        assert!(!at_side_edge((500, 300), monitor, HudSide::Right));
        assert!(at_side_edge((-1920, -200), monitor, HudSide::Left));
        assert!(!at_side_edge((-1920, -201), monitor, HudSide::Left));
    }

    #[test]
    fn card_rects_hug_their_side_and_stay_centred() {
        let monitor = (0, 0, 1920, 1080);
        assert_eq!(
            hud_card_rect(HudSide::Left, monitor, 1.0),
            (0, 442, 42, 196)
        );
        assert_eq!(
            hud_card_rect(HudSide::Right, monitor, 1.0),
            (1878, 442, 42, 196)
        );
        assert_eq!(
            hud_card_rect(HudSide::Left, monitor, 1.5),
            (0, 393, 63, 294)
        );
        assert_eq!(
            hud_card_rect(HudSide::Right, monitor, 1.5),
            (1857, 393, 63, 294)
        );
        let negative = (-1920, -200, 1920, 1080);
        assert_eq!(
            hud_card_rect(HudSide::Left, negative, 1.0),
            (-1920, 242, 42, 196)
        );
        assert_eq!(
            hud_card_rect(HudSide::Right, negative, 1.0),
            (-42, 242, 42, 196)
        );
    }

    #[test]
    fn card_rects_match_the_original_inline_maths() {
        // The mouse hook computed the cards inline; the helper must agree.
        for (mon, scale) in [
            ((0, 0, 1920, 1080), 1.0),
            ((0, 0, 2560, 1440), 1.25),
            ((-2560, 0, 2560, 1440), 1.75),
            ((100, -50, 1366, 768), 0.8),
        ] {
            let (mx, my, mw, mh) = mon;
            let nw = (42.0 * scale) as i32;
            let nh = (196.0 * scale) as i32;
            let ny = my + (mh / 2) - (nh / 2);
            assert_eq!(hud_card_rect(HudSide::Left, mon, scale), (mx, ny, nw, nh));
            assert_eq!(
                hud_card_rect(HudSide::Right, mon, scale),
                (mx + mw - nw, ny, nw, nh)
            );
        }
    }

    fn sides(volume_side: HudSide, brightness_side: HudSide) -> HudConfig {
        HudConfig {
            volume_side,
            brightness_side,
            ..HudConfig::DEFAULT
        }
    }

    /// `(volume, brightness)` slot offsets on `height` physical px at `scale`.
    fn offsets(config: HudConfig, height: i32, scale: f64) -> (f64, f64) {
        (
            slot_offset(config, Hud::Volume, height, scale),
            slot_offset(config, Hud::Brightness, height, scale),
        )
    }

    const STACKED: (f64, f64) = (-114.0, 114.0);
    const CENTRED: (f64, f64) = (0.0, 0.0);

    #[test]
    fn stack_uses_a_196_card_a_32_gap_and_13_px_flares() {
        // The gap clearing both flares is checked at compile time.
        assert_eq!(CARD_HEIGHT, 196.0);
        assert_eq!(STACK_GAP, 32.0);
        assert_eq!(FLARE, 13.0);
        assert_eq!(STACK_HEIGHT, 424.0);
        assert_eq!(STACK_EXTENT, 450.0);
        assert_eq!(STACK_OFFSET, 114.0);
        assert_eq!(STACK_OFFSET, (CARD_HEIGHT + STACK_GAP) / 2.0);
    }

    #[test]
    fn both_hud_on_the_left_stack_volume_above_brightness() {
        let config = sides(HudSide::Left, HudSide::Left);
        assert_eq!(offsets(config, 1080, 1.0), STACKED);
    }

    #[test]
    fn both_hud_on_the_right_stack_volume_above_brightness() {
        let config = sides(HudSide::Right, HudSide::Right);
        assert_eq!(offsets(config, 1080, 1.0), STACKED);
    }

    #[test]
    fn volume_left_brightness_right_stay_centred() {
        let config = sides(HudSide::Left, HudSide::Right);
        assert_eq!(offsets(config, 1080, 1.0), CENTRED);
    }

    #[test]
    fn volume_right_brightness_left_stay_centred() {
        let config = sides(HudSide::Right, HudSide::Left);
        assert_eq!(offsets(config, 1080, 1.0), CENTRED);
    }

    #[test]
    fn default_settings_keep_the_centred_layout() {
        assert_eq!(offsets(HudConfig::DEFAULT, 1080, 1.0), CENTRED);
        let config = HudConfig::from_settings(&HashMap::new());
        assert_eq!(offsets(config, 1080, 1.0), CENTRED);
    }

    #[test]
    fn invalid_or_missing_settings_fall_back_to_the_centred_layout() {
        for invalid in [
            json!(""),
            json!("top"),
            json!("Left"),
            json!(" right"),
            json!(true),
            json!(0),
            json!(null),
        ] {
            let config = HudConfig::from_settings(&settings(&[
                ("bloom-volume-overlay-position", invalid.clone()),
                ("bloom-brightness-overlay-position", invalid),
            ]));
            assert_eq!(offsets(config, 1080, 1.0), CENTRED);
        }
        // One valid setting is still honoured next to an invalid one.
        let config = HudConfig::from_settings(&settings(&[
            ("bloom-volume-overlay-position", json!("right")),
            ("bloom-brightness-overlay-position", json!("nonsense")),
        ]));
        assert_eq!(offsets(config, 1080, 1.0), STACKED);
    }

    /// `(devicePixelRatio, bloom-scale, the fewest physical rows that
    /// fit)`. The same table is in scripts/hudSide.test.ts
    /// (`FIT_THRESHOLDS`), so both sides must reach the same decision at
    /// every boundary.
    const FIT_THRESHOLDS: [(f64, f64, i32); 12] = [
        (1.0, 1.0, 450),
        (1.25, 1.0, 563),
        (1.5, 1.0, 675),
        (1.75, 1.0, 788),
        (2.0, 1.0, 900),
        (1.25, 1.1, 619),
        (1.5, 1.1, 743),
        (1.75, 0.9, 709),
        // 1.5 * 0.8 is 1.2000000000000002 in binary, so 540.0000000000001 rows.
        (1.5, 0.8, 541),
        (1.0, 1.3, 585),
        (1.25, 1.15, 647),
        (1.75, 1.2, 945),
    ];

    #[test]
    fn stacks_from_exactly_the_threshold_for_whole_and_fractional_scales() {
        let left = sides(HudSide::Left, HudSide::Left);
        let right = sides(HudSide::Right, HudSide::Right);
        for (dpr, bloom_scale, threshold) in FIT_THRESHOLDS {
            let scale = dpr * bloom_scale;
            assert!(!stack_fits(threshold - 1, scale), "{dpr} x {bloom_scale}");
            assert!(stack_fits(threshold, scale), "{dpr} x {bloom_scale}");
            assert!(stack_fits(threshold + 1, scale), "{dpr} x {bloom_scale}");
            assert_eq!(offsets(left, threshold - 1, scale), CENTRED);
            assert_eq!(offsets(left, threshold, scale), STACKED);
            assert_eq!(offsets(right, threshold + 1, scale), STACKED);
        }
    }

    #[test]
    fn a_screen_too_short_for_the_pair_falls_back_to_centred() {
        let shared = sides(HudSide::Left, HudSide::Left);
        // 424 px of cards fit 440, but not with their flares.
        assert!(!stack_fits(440, 1.0));
        assert_eq!(offsets(shared, 440, 1.0), CENTRED);
        assert_eq!(
            offsets(sides(HudSide::Right, HudSide::Right), 300, 1.0),
            CENTRED
        );
        // 1366x768 at 175%: 788 rows needed.
        assert_eq!(offsets(shared, 768, 1.75), CENTRED);
    }

    #[test]
    fn a_scale_too_large_for_the_screen_falls_back_to_centred() {
        let shared = sides(HudSide::Left, HudSide::Left);
        // 450 * 2 = 900 rows: fits 1080, not 768.
        assert_eq!(offsets(shared, 1080, 2.0), STACKED);
        assert_eq!(offsets(shared, 768, 2.0), CENTRED);
        assert_eq!(
            offsets(sides(HudSide::Right, HudSide::Right), 1080, 3.0),
            CENTRED
        );
        assert_eq!(offsets(shared, 2160, 1e300), CENTRED);
    }

    #[test]
    fn invalid_screen_sizes_and_scales_fall_back_to_centred() {
        let shared = sides(HudSide::Left, HudSide::Left);
        for (height, scale) in [
            (1080, f64::NAN),
            (1080, f64::INFINITY),
            (1080, f64::NEG_INFINITY),
            (0, 1.0),
            (-1080, 1.0),
            (i32::MIN, 1.0),
            (1080, 0.0),
            (1080, -1.0),
        ] {
            assert!(!stack_fits(height, scale));
            assert_eq!(offsets(shared, height, scale), CENTRED);
        }
    }

    #[test]
    fn slot_rects_stack_as_a_centred_group_on_a_shared_edge() {
        let monitor = (0, 0, 1920, 1080);
        let left = sides(HudSide::Left, HudSide::Left);
        // Cards 424 tall, centred on 540: 328..752, a 32 px gap at 524..556;
        // the flares reach 315..765.
        assert_eq!(
            hud_slot_rect(left, Hud::Volume, monitor, 1.0),
            (0, 328, 42, 196)
        );
        assert_eq!(
            hud_slot_rect(left, Hud::Brightness, monitor, 1.0),
            (0, 556, 42, 196)
        );
        let right = sides(HudSide::Right, HudSide::Right);
        assert_eq!(
            hud_slot_rect(right, Hud::Volume, monitor, 1.0),
            (1878, 328, 42, 196)
        );
        assert_eq!(
            hud_slot_rect(right, Hud::Brightness, monitor, 1.0),
            (1878, 556, 42, 196)
        );
        // At 1.5x on a monitor below the origin: offset 171 physical px.
        let below = (-1920, -200, 1920, 1080);
        assert_eq!(
            hud_slot_rect(left, Hud::Volume, below, 1.5),
            (-1920, 22, 63, 294)
        );
        assert_eq!(
            hud_slot_rect(left, Hud::Brightness, below, 1.5),
            (-1920, 364, 63, 294)
        );
    }

    #[test]
    fn slot_rects_are_the_centred_card_without_a_shared_edge_or_room() {
        let monitors = [
            ((0, 0, 1920, 1080), 1.0),
            ((0, 0, 2560, 1440), 1.25),
            ((-2560, 0, 2560, 1440), 1.75),
            ((100, -50, 1366, 768), 0.8),
            // Too short for the pair: centred even on a shared edge.
            ((0, 0, 1366, 768), 2.0),
        ];
        for (monitor, scale) in monitors {
            for config in every_config() {
                let shared =
                    config.volume_side == config.brightness_side && stack_fits(monitor.3, scale);
                for hud in [Hud::Volume, Hud::Brightness] {
                    let centred = hud_card_rect(config.side(hud), monitor, scale);
                    let slot = hud_slot_rect(config, hud, monitor, scale);
                    if shared {
                        assert_eq!((slot.0, slot.2, slot.3), (centred.0, centred.2, centred.3));
                        assert_ne!(slot.1, centred.1);
                    } else {
                        assert_eq!(slot, centred);
                    }
                }
            }
        }
    }

    #[test]
    fn the_band_holds_every_card_in_the_middle_of_the_display() {
        let monitor = (-3840, 100, 3840, 2160);
        for config in every_config() {
            for scale in [1.0, 1.25, 1.5, 2.0, 3.0] {
                let (x, y, width, height) = band(config, None, monitor, scale);
                assert!(((y + height / 2) - (100 + 1080)).abs() <= 1);
                for hud in [Hud::Volume, Hud::Brightness] {
                    let card = hud_slot_rect(config, hud, monitor, scale);
                    assert!(card.0 >= x && card.0 + card.2 <= x + width);
                    assert!(card.1 >= y && card.1 + card.3 <= y + height);
                }
            }
        }
        let stacked = config(HudSide::Right, HudSide::Right, true, true);
        assert_eq!(band(stacked, None, monitor, 1.0), (-320, 920, 320, 520));
        // A display smaller than the strip, and a scale nobody knows yet.
        let small = (0, 0, 300, 400);
        assert_eq!(band(stacked, None, small, 1.0), small);
        assert_eq!(band(stacked, None, monitor, f64::NAN), monitor);
    }

    #[test]
    fn the_band_of_the_capsule_is_at_its_edge() {
        let monitor = (-1920, 100, 1920, 1080);
        let at = |layout, edge| {
            let stacked = config(HudSide::Right, HudSide::Right, true, true);
            band(stacked, capsule(layout, edge), monitor, 1.5)
        };
        let pill = Some("horizontal-pill");
        assert_eq!(at(pill, Some("top")), (-1920, 100, 1920, 780));
        assert_eq!(at(pill, None), (-1920, 400, 1920, 780));
        // The other shapes stay in the middle of their side.
        for layout in [None, Some("radial-dial")] {
            assert_eq!(at(layout, Some("top")), (-480, 250, 480, 780));
        }
    }

    #[test]
    fn slot_rects_cannot_overflow() {
        let shared = sides(HudSide::Left, HudSide::Left);
        for scale in [f64::INFINITY, f64::NAN, -1.0, 0.0, 1e300] {
            let volume = hud_slot_rect(shared, Hud::Volume, (100, 0, 1920, 1080), scale);
            assert_eq!(
                volume,
                hud_card_rect(HudSide::Left, (100, 0, 1920, 1080), scale)
            );
        }
        // A monitor at the bottom of the coordinate space still stacks.
        let edge = (0, i32::MAX - 1080, 1920, 1080);
        let brightness = hud_slot_rect(shared, Hud::Brightness, edge, 1.0);
        assert_eq!(brightness.1, i32::MAX - 1080 + 556);
    }

    const MONITOR: MonitorRect = (0, 0, 1920, 1080);

    /// What the mouse hook's click-through test took before the slots:
    /// the centred card at both edges, whatever sat there.
    fn centred_cards_hit(cursor: (i32, i32), monitor: MonitorRect, scale: f64) -> bool {
        rect_contains(hud_card_rect(HudSide::Left, monitor, scale), cursor)
            || rect_contains(hud_card_rect(HudSide::Right, monitor, scale), cursor)
    }

    /// A grid of points across `monitor`, including every card edge at
    /// 1x and the pixels just past them.
    fn grid(monitor: MonitorRect) -> Vec<(i32, i32)> {
        let (x, y, w, h) = monitor;
        let mut xs: Vec<i32> = (x - 2..=x + 45).collect();
        xs.extend(x + w - 45..=x + w + 2);
        xs.extend([x + w / 2]);
        let ys: Vec<i32> = (y - 2..=y + h + 2).collect();
        xs.iter()
            .flat_map(|&px| ys.iter().map(move |&py| (px, py)))
            .collect()
    }

    #[test]
    fn shared_left_edge_hits_volume_above_and_brightness_below() {
        let left = sides(HudSide::Left, HudSide::Left);
        // Volume 328..=524, brightness 556..=752, both 0..=42 wide.
        for (cursor, volume, brightness) in [
            ((0, 328), true, false),
            ((42, 524), true, false),
            ((21, 400), true, false),
            ((0, 327), false, false),
            ((43, 400), false, false),
            ((21, 525), false, false),
            ((21, 540), false, false),
            ((21, 555), false, false),
            ((0, 556), false, true),
            ((42, 752), false, true),
            ((21, 650), false, true),
            ((21, 753), false, false),
            ((43, 650), false, false),
        ] {
            assert_eq!(
                over_card(left, Hud::Volume, cursor, MONITOR, 1.0),
                volume,
                "{cursor:?}"
            );
            assert_eq!(
                over_card(left, Hud::Brightness, cursor, MONITOR, 1.0),
                brightness,
                "{cursor:?}"
            );
            assert_eq!(
                over_any_card(left, cursor, MONITOR, 1.0),
                volume || brightness,
                "{cursor:?}"
            );
        }
    }

    #[test]
    fn shared_right_edge_hits_volume_above_and_brightness_below() {
        let right = sides(HudSide::Right, HudSide::Right);
        // Volume 328..=524, brightness 556..=752, both 1878..=1920 wide.
        for (cursor, volume, brightness) in [
            ((1878, 328), true, false),
            ((1920, 524), true, false),
            ((1900, 400), true, false),
            ((1877, 400), false, false),
            ((1900, 327), false, false),
            ((1900, 540), false, false),
            ((1878, 556), false, true),
            ((1920, 752), false, true),
            ((1900, 650), false, true),
            ((1877, 650), false, false),
            ((1900, 753), false, false),
        ] {
            assert_eq!(
                over_card(right, Hud::Volume, cursor, MONITOR, 1.0),
                volume,
                "{cursor:?}"
            );
            assert_eq!(
                over_card(right, Hud::Brightness, cursor, MONITOR, 1.0),
                brightness,
                "{cursor:?}"
            );
            assert_eq!(
                over_any_card(right, cursor, MONITOR, 1.0),
                volume || brightness,
                "{cursor:?}"
            );
        }
    }

    #[test]
    fn opposite_edges_hit_exactly_the_centred_cards_as_before() {
        let monitors = [
            (MONITOR, 1.0),
            ((-2560, 0, 2560, 1440), 1.25),
            ((100, -50, 1366, 768), 1.75),
        ];
        // A HUD that is off has no card to hit: `an_off_hud_takes_no_clicks`.
        let both_on = |c: &HudConfig| c.volume_overlay && c.brightness_overlay;
        let opposite = |c: &HudConfig| c.volume_side != c.brightness_side;
        for config in every_config().filter(opposite).filter(both_on) {
            for (monitor, scale) in monitors {
                for hud in [Hud::Volume, Hud::Brightness] {
                    assert_eq!(
                        hud_slot_rect(config, hud, monitor, scale),
                        hud_card_rect(config.side(hud), monitor, scale)
                    );
                }
                for cursor in grid(monitor) {
                    assert_eq!(
                        over_any_card(config, cursor, monitor, scale),
                        centred_cards_hit(cursor, monitor, scale),
                        "{config:?} {cursor:?}"
                    );
                }
            }
        }
    }

    #[test]
    fn a_shared_edge_too_short_to_stack_hits_the_centred_card() {
        // 1366x768 at 175% needs 788 rows: both cards stay centred.
        let monitor = (0, 0, 1366, 768);
        let left = sides(HudSide::Left, HudSide::Left);
        let centred = hud_card_rect(HudSide::Left, monitor, 1.75);
        assert_eq!(hud_slot_rect(left, Hud::Volume, monitor, 1.75), centred);
        assert_eq!(hud_slot_rect(left, Hud::Brightness, monitor, 1.75), centred);
        for cursor in grid(monitor) {
            let on_card = rect_contains(centred, cursor);
            assert_eq!(over_card(left, Hud::Volume, cursor, monitor, 1.75), on_card);
            assert_eq!(over_any_card(left, cursor, monitor, 1.75), on_card);
        }
    }

    #[test]
    fn the_stack_fills_a_monitor_exactly_at_the_fit_boundary() {
        let left = sides(HudSide::Left, HudSide::Left);
        // 450 rows at 1x: the flares reach the top and bottom rows exactly.
        let exact = (0, 0, 800, 450);
        let volume = hud_slot_rect(left, Hud::Volume, exact, 1.0);
        let brightness = hud_slot_rect(left, Hud::Brightness, exact, 1.0);
        assert_eq!(volume, (0, 13, 42, 196));
        assert_eq!(brightness, (0, 241, 42, 196));
        assert_eq!(volume.1 - FLARE as i32, 0);
        assert_eq!(brightness.1 + brightness.3 + FLARE as i32, 450);
        assert!(over_card(left, Hud::Volume, (21, 13), exact, 1.0));
        assert!(over_card(left, Hud::Brightness, (21, 437), exact, 1.0));
        // One row short: centred, as before.
        let short = (0, 0, 800, 449);
        let centred = hud_card_rect(HudSide::Left, short, 1.0);
        assert_eq!(hud_slot_rect(left, Hud::Volume, short, 1.0), centred);
        assert_eq!(hud_slot_rect(left, Hud::Brightness, short, 1.0), centred);
        assert!(!over_card(left, Hud::Volume, (21, 13), short, 1.0));
        // One row more: still stacked.
        let tall = (0, 0, 800, 451);
        assert_ne!(
            hud_slot_rect(left, Hud::Volume, tall, 1.0),
            hud_card_rect(HudSide::Left, tall, 1.0)
        );
    }

    #[test]
    fn volume_hover_persists_over_the_upper_slot_only() {
        let left = sides(HudSide::Left, HudSide::Left);
        // Over the upper slot, including where it sits above the old centred card.
        assert!(over_card(left, Hud::Volume, (21, 330), MONITOR, 1.0));
        assert!(over_card(left, Hud::Volume, (21, 500), MONITOR, 1.0));
        // Not in the gap, nor over the brightness card, though both are
        // inside the old centred volume card (442..=638).
        assert!(rect_contains(
            hud_card_rect(HudSide::Left, MONITOR, 1.0),
            (21, 540)
        ));
        assert!(!over_card(left, Hud::Volume, (21, 540), MONITOR, 1.0));
        assert!(!over_card(left, Hud::Volume, (21, 600), MONITOR, 1.0));
        // On opposite edges it is the centred card, as before.
        for config in [HudConfig::DEFAULT, sides(HudSide::Right, HudSide::Left)] {
            let card = hud_card_rect(config.volume_side, MONITOR, 1.0);
            for cursor in grid(MONITOR) {
                assert_eq!(
                    over_card(config, Hud::Volume, cursor, MONITOR, 1.0),
                    rect_contains(card, cursor)
                );
            }
        }
    }

    #[test]
    fn an_off_hud_takes_no_clicks() {
        let mut config = sides(HudSide::Left, HudSide::Right);
        config.volume_overlay = false;
        config.brightness_overlay = true;
        let volume = hud_slot_rect(config, Hud::Volume, MONITOR, 1.0);
        let brightness = hud_slot_rect(config, Hud::Brightness, MONITOR, 1.0);
        let on_volume = (volume.0 + volume.2 / 2, volume.1 + volume.3 / 2);
        let on_brightness = (
            brightness.0 + brightness.2 / 2,
            brightness.1 + brightness.3 / 2,
        );
        assert!(!over_any_card(config, on_volume, MONITOR, 1.0));
        assert!(over_any_card(config, on_brightness, MONITOR, 1.0));
    }

    #[test]
    fn click_through_takes_both_stacked_cards_and_nothing_else() {
        for config in [
            sides(HudSide::Left, HudSide::Left),
            sides(HudSide::Right, HudSide::Right),
        ] {
            let volume = hud_slot_rect(config, Hud::Volume, MONITOR, 1.0);
            let brightness = hud_slot_rect(config, Hud::Brightness, MONITOR, 1.0);
            for cursor in grid(MONITOR) {
                let expected = rect_contains(volume, cursor) || rect_contains(brightness, cursor);
                assert_eq!(
                    over_any_card(config, cursor, MONITOR, 1.0),
                    expected,
                    "{cursor:?}"
                );
            }
            // Both slots take input; the gap and the edge with no HUD don't.
            let x = volume.0 + 21;
            assert!(over_any_card(config, (x, 400), MONITOR, 1.0));
            assert!(over_any_card(config, (x, 650), MONITOR, 1.0));
            assert!(!over_any_card(config, (x, 540), MONITOR, 1.0));
            let other_edge = if volume.0 == 0 { 1900 } else { 21 };
            assert!(!over_any_card(config, (other_edge, 540), MONITOR, 1.0));
            assert!(!over_any_card(config, (960, 540), MONITOR, 1.0));
        }
    }

    #[test]
    fn stacked_cards_never_overlap() {
        let monitors = [
            (0, 0, 1920, 1080),
            (0, 0, 2560, 1440),
            (-3840, -400, 3840, 2160),
            (100, -50, 1366, 768),
            (0, 0, 800, 450),
        ];
        let mut scales: Vec<f64> = FIT_THRESHOLDS.iter().map(|(d, b, _)| d * b).collect();
        scales.extend((5..=400).map(|step| f64::from(step) / 100.0));
        let mut stacked = 0;
        for monitor in monitors {
            for &scale in &scales {
                if !stack_fits(monitor.3, scale) {
                    continue;
                }
                stacked += 1;
                for config in [
                    sides(HudSide::Left, HudSide::Left),
                    sides(HudSide::Right, HudSide::Right),
                ] {
                    let volume = hud_slot_rect(config, Hud::Volume, monitor, scale);
                    let brightness = hud_slot_rect(config, Hud::Brightness, monitor, scale);
                    // Containment includes the edges, so a shared row
                    // would hit both: the volume card must end above it.
                    assert!(volume.1 + volume.3 < brightness.1, "{monitor:?} x {scale}");
                    assert!(volume.1 < brightness.1);
                    let row = volume.1 + volume.3;
                    assert!(!over_card(
                        config,
                        Hud::Brightness,
                        (volume.0, row),
                        monitor,
                        scale
                    ));
                    assert!(!over_card(
                        config,
                        Hud::Volume,
                        (volume.0, brightness.1),
                        monitor,
                        scale
                    ));
                }
            }
        }
        assert!(stacked > 500, "too few stacked layouts checked: {stacked}");
    }

    #[test]
    fn rect_containment_includes_the_edges() {
        let rect = (10, 20, 30, 40);
        assert!(rect_contains(rect, (10, 20)));
        assert!(rect_contains(rect, (40, 60)));
        assert!(!rect_contains(rect, (9, 20)));
        assert!(!rect_contains(rect, (41, 60)));
        assert!(!rect_contains(rect, (10, 61)));
    }

    #[test]
    fn rect_containment_cannot_overflow() {
        // An absurd `bloom-scale` saturates a card to i32::MAX wide.
        let huge = (100, 100, i32::MAX, i32::MAX);
        assert!(rect_contains(huge, (100, 100)));
        assert!(rect_contains(huge, (i32::MAX, i32::MAX)));
        assert!(!rect_contains(huge, (99, 100)));
        let card = hud_card_rect(HudSide::Left, (100, 0, 1920, 1080), f64::INFINITY);
        assert!(rect_contains(card, (100, 540)));
        assert!(!rect_contains(card, (99, 540)));
    }

    #[test]
    fn hover_ends_are_emitted_before_hover_starts() {
        // Ownership moves from brightness to volume on a shared edge.
        assert_eq!(
            ordered_hover_transitions((Some(false), Some(true)), (true, false)),
            [Some((Hud::Brightness, false)), Some((Hud::Volume, true))]
        );
        // And from volume to brightness.
        assert_eq!(
            ordered_hover_transitions((Some(true), Some(false)), (false, true)),
            [Some((Hud::Volume, false)), Some((Hud::Brightness, true))]
        );
    }

    #[test]
    fn hover_transitions_report_only_changes() {
        assert_eq!(
            ordered_hover_transitions((Some(true), Some(false)), (true, false)),
            [None, None]
        );
        assert_eq!(
            ordered_hover_transitions((Some(false), Some(false)), (false, true)),
            [Some((Hud::Brightness, true)), None]
        );
        assert_eq!(
            ordered_hover_transitions((Some(true), Some(true)), (false, false)),
            [Some((Hud::Volume, false)), Some((Hud::Brightness, false))]
        );
        // The first frame reports both HUDs even when nothing is hovered.
        assert_eq!(
            ordered_hover_transitions((None, None), (false, false)),
            [Some((Hud::Volume, false)), Some((Hud::Brightness, false))]
        );
    }

    #[test]
    fn hover_events_keep_their_existing_names() {
        assert_eq!(Hud::Volume.hover_event(), "volume-edge-hover");
        assert_eq!(Hud::Brightness.hover_event(), "brightness-edge-hover");
    }

    const PRIMARY: MonitorRect = (0, 0, 1920, 1080);
    const AT_LEFT: (i32, i32) = (0, 540);
    const AT_RIGHT: (i32, i32) = (1919, 540);
    const MIDDLE: (i32, i32) = (960, 540);

    #[test]
    fn each_side_combination_hovers_from_the_right_edges() {
        use HudSide::{Left, Right};
        // (volume side, brightness side, left edge hits, right edge hits)
        let cases = [
            (Left, Right, (true, false), (false, true)),
            (Right, Left, (false, true), (true, false)),
            (Left, Left, (true, false), (false, false)),
            (Right, Right, (false, false), (true, false)),
        ];
        for (volume, brightness, left, right) in cases {
            let config = config(volume, brightness, true, true);
            assert_eq!(
                edge_hits(config, AT_LEFT, PRIMARY, false),
                left,
                "{config:?}"
            );
            assert_eq!(
                edge_hits(config, AT_RIGHT, PRIMARY, false),
                right,
                "{config:?}"
            );
            assert_eq!(edge_hits(config, MIDDLE, PRIMARY, false), (false, false));
        }
    }

    #[test]
    fn a_shared_edge_hovers_volume_unless_it_cannot_claim_it() {
        for side in [HudSide::Left, HudSide::Right] {
            let at_edge = if side == HudSide::Left {
                AT_LEFT
            } else {
                AT_RIGHT
            };
            let hits = |config: HudConfig| edge_hits(config, at_edge, PRIMARY, false);
            assert_eq!(hits(config(side, side, true, true)), (true, false));
            assert_eq!(hits(config(side, side, false, true)), (false, true));
            assert_eq!(hits(config(side, side, true, false)), (true, false));
            assert_eq!(hits(config(side, side, false, false)), (false, false));
            let mut volume_overlay_off = config(side, side, true, true);
            volume_overlay_off.volume_overlay = false;
            assert_eq!(hits(volume_overlay_off), (false, true));
            let mut brightness_overlay_off = config(side, side, true, true);
            brightness_overlay_off.brightness_overlay = false;
            assert_eq!(hits(brightness_overlay_off), (true, false));
        }
    }

    #[test]
    fn edge_hits_follow_ownership_for_every_config() {
        for config in every_config() {
            for (edge, at_edge) in [(HudSide::Left, AT_LEFT), (HudSide::Right, AT_RIGHT)] {
                let (volume, brightness) = edge_hits(config, at_edge, PRIMARY, false);
                let owner = config.edge_owner(edge);
                assert_eq!(volume, owner == Some(Hud::Volume), "{config:?} {edge:?}");
                assert_eq!(
                    brightness,
                    owner == Some(Hud::Brightness),
                    "{config:?} {edge:?}"
                );
                assert!(!(volume && brightness), "{config:?} {edge:?}");
            }
            assert_eq!(edge_hits(config, MIDDLE, PRIMARY, false), (false, false));
        }
    }

    #[test]
    fn a_stacked_shared_left_edge_opens_both_huds() {
        let left = config(HudSide::Left, HudSide::Left, true, true);
        assert_eq!(edge_hits(left, AT_LEFT, PRIMARY, true), (true, true));
        assert_eq!(edge_hits(left, AT_RIGHT, PRIMARY, true), (false, false));
        assert_eq!(edge_hits(left, MIDDLE, PRIMARY, true), (false, false));
    }

    #[test]
    fn a_stacked_shared_right_edge_opens_both_huds() {
        let right = config(HudSide::Right, HudSide::Right, true, true);
        assert_eq!(edge_hits(right, AT_RIGHT, PRIMARY, true), (true, true));
        assert_eq!(edge_hits(right, AT_LEFT, PRIMARY, true), (false, false));
        assert_eq!(edge_hits(right, MIDDLE, PRIMARY, true), (false, false));
    }

    #[test]
    fn stacked_only_huds_that_can_claim_the_edge_open() {
        for (side, at_edge) in [(HudSide::Left, AT_LEFT), (HudSide::Right, AT_RIGHT)] {
            // Edge hover off for one HUD: the other still opens.
            let volume_only = config(side, side, true, false);
            assert_eq!(
                edge_hits(volume_only, at_edge, PRIMARY, true),
                (true, false)
            );
            let brightness_only = config(side, side, false, true);
            assert_eq!(
                edge_hits(brightness_only, at_edge, PRIMARY, true),
                (false, true)
            );
            let neither = config(side, side, false, false);
            assert_eq!(edge_hits(neither, at_edge, PRIMARY, true), (false, false));
            // An overlay that is off never opens, edge hover or not.
            let volume_off = HudConfig {
                volume_overlay: false,
                ..config(side, side, true, true)
            };
            assert_eq!(edge_hits(volume_off, at_edge, PRIMARY, true), (false, true));
            let brightness_off = HudConfig {
                brightness_overlay: false,
                ..config(side, side, true, true)
            };
            assert_eq!(
                edge_hits(brightness_off, at_edge, PRIMARY, true),
                (true, false)
            );
        }
    }

    #[test]
    fn a_shared_edge_without_room_to_stack_opens_one_hud_volume_first() {
        for (side, at_edge) in [(HudSide::Left, AT_LEFT), (HudSide::Right, AT_RIGHT)] {
            let both = config(side, side, true, true);
            assert_eq!(edge_hits(both, at_edge, PRIMARY, false), (true, false));
            let brightness_only = config(side, side, false, true);
            assert_eq!(
                edge_hits(brightness_only, at_edge, PRIMARY, false),
                (false, true)
            );
        }
    }

    #[test]
    fn opposite_edges_hover_the_same_whether_or_not_stacked_is_asked() {
        for config in every_config().filter(|c| c.volume_side != c.brightness_side) {
            for cursor in [AT_LEFT, AT_RIGHT, MIDDLE] {
                assert_eq!(
                    edge_hits(config, cursor, PRIMARY, true),
                    edge_hits(config, cursor, PRIMARY, false),
                    "{config:?} {cursor:?}"
                );
            }
        }
    }

    #[test]
    fn stacking_only_adds_the_hud_that_could_claim_the_edge() {
        for config in every_config() {
            for cursor in [AT_LEFT, AT_RIGHT, MIDDLE] {
                let one = edge_hits(config, cursor, PRIMARY, false);
                let both = edge_hits(config, cursor, PRIMARY, true);
                // Everything that hit before still hits.
                assert!(!one.0 || both.0, "{config:?} {cursor:?}");
                assert!(!one.1 || both.1, "{config:?} {cursor:?}");
                // A HUD only hits if it can claim an edge, at its own edge.
                for (hud, hit) in [(Hud::Volume, both.0), (Hud::Brightness, both.1)] {
                    if hit {
                        assert!(config.edge_trigger(hud), "{config:?} {hud:?}");
                        assert!(
                            at_side_edge(cursor, PRIMARY, config.side(hud)),
                            "{config:?} {hud:?}"
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn the_hover_stacking_decision_is_the_slot_layout() {
        for config in every_config() {
            for (height, scale) in [(1080, 1.0), (768, 1.75), (450, 1.0), (449, 1.0)] {
                let stacks = stacked(config, height, scale);
                let offset = slot_offset(config, Hud::Volume, height, scale);
                assert_eq!(stacks, offset != 0.0, "{config:?} {height} {scale}");
            }
        }
        let left = config(HudSide::Left, HudSide::Left, true, true);
        assert!(stacked(left, 1080, 1.0));
        assert!(!stacked(left, 768, 1.75));
        assert!(!stacked(
            config(HudSide::Left, HudSide::Right, true, true),
            1080,
            1.0
        ));
    }

    #[test]
    fn each_hud_keeps_its_hover_at_its_edge_or_on_its_own_card() {
        for hud in [Hud::Volume, Hud::Brightness] {
            // At the edge: always, hover going or not.
            assert!(keeps_hover(hud, true, false, false, false));
            // On its card: only once its hover is going.
            assert!(keeps_hover(hud, false, true, true, false));
            assert!(!keeps_hover(hud, false, false, true, false));
            // Neither: the hover is let go.
            assert!(!keeps_hover(hud, false, true, false, false));
        }
    }

    #[test]
    fn only_the_volume_hover_is_kept_by_the_open_mixer() {
        assert!(keeps_hover(Hud::Volume, false, true, false, true));
        assert!(keeps_hover(Hud::Volume, false, false, false, true));
        assert!(!keeps_hover(Hud::Brightness, false, true, false, true));
    }

    #[test]
    fn stacked_each_card_keeps_only_its_own_hud() {
        for side in [HudSide::Left, HudSide::Right] {
            let stacked = config(side, side, true, true);
            let x = if side == HudSide::Left { 21 } else { 1900 };
            // Volume's upper card, brightness's lower one, the gap between.
            for (cursor, volume, brightness) in [
                ((x, 400), true, false),
                ((x, 650), false, true),
                ((x, 540), false, false),
            ] {
                let keeps = |hud: Hud| {
                    let card = over_card(stacked, hud, cursor, MONITOR, 1.0);
                    keeps_hover(hud, false, true, card, false)
                };
                assert_eq!(keeps(Hud::Volume), volume, "{side:?} {cursor:?}");
                assert_eq!(keeps(Hud::Brightness), brightness, "{side:?} {cursor:?}");
            }
        }
    }

    #[test]
    fn opposite_edges_each_card_keeps_its_own_hud() {
        let default = HudConfig::DEFAULT;
        // Brightness's centred card on the right, volume's on the left.
        let keeps = |hud: Hud, cursor: (i32, i32)| {
            let card = over_card(default, hud, cursor, MONITOR, 1.0);
            keeps_hover(hud, false, true, card, false)
        };
        assert!(keeps(Hud::Brightness, (1900, 540)));
        assert!(!keeps(Hud::Volume, (1900, 540)));
        assert!(keeps(Hud::Volume, (21, 540)));
        assert!(!keeps(Hud::Brightness, (21, 540)));
    }

    #[test]
    fn both_hovers_start_and_end_as_one_event_each() {
        // Reaching a stacked shared edge: one start per HUD, volume first.
        assert_eq!(
            ordered_hover_transitions((Some(false), Some(false)), (true, true)),
            [Some((Hud::Volume, true)), Some((Hud::Brightness, true))]
        );
        // Staying there sends nothing more, so no timer is reset.
        assert_eq!(
            ordered_hover_transitions((Some(true), Some(true)), (true, true)),
            [None, None]
        );
        // Onto the volume card, which keeps volume's hover: brightness ends alone.
        assert_eq!(
            ordered_hover_transitions((Some(true), Some(true)), (true, false)),
            [Some((Hud::Brightness, false)), None]
        );
        // Leaving the edge: each ends once.
        assert_eq!(
            ordered_hover_transitions((Some(true), Some(true)), (false, false)),
            [Some((Hud::Volume, false)), Some((Hud::Brightness, false))]
        );
    }

    #[test]
    fn edge_hits_stay_on_the_monitor() {
        let shared_left = config(HudSide::Left, HudSide::Left, true, true);
        let shared_right = config(HudSide::Right, HudSide::Right, true, true);
        // Neighbouring monitors on either side of the primary.
        assert_eq!(
            edge_hits(shared_left, (-1, 540), PRIMARY, false),
            (false, false)
        );
        assert_eq!(
            edge_hits(shared_right, (1921, 540), PRIMARY, false),
            (false, false)
        );
        // The last row and column are on the monitor; the next ones are not.
        assert_eq!(
            edge_hits(shared_left, (0, 0), PRIMARY, false),
            (true, false)
        );
        assert_eq!(
            edge_hits(shared_right, (1919, 1079), PRIMARY, false),
            (true, false)
        );
        assert_eq!(
            edge_hits(shared_right, (1920, 1080), PRIMARY, false),
            (false, false)
        );
        // A primary monitor in negative virtual-desktop coordinates.
        let negative = (-1920, -200, 1920, 1080);
        let swapped = config(HudSide::Right, HudSide::Left, true, true);
        assert_eq!(
            edge_hits(swapped, (-1920, 300), negative, false),
            (false, true)
        );
        assert_eq!(
            edge_hits(swapped, (-1, 300), negative, false),
            (true, false)
        );
        assert_eq!(
            edge_hits(swapped, (-1921, 300), negative, false),
            (false, false)
        );
        assert_eq!(
            edge_hits(swapped, (1, 300), negative, false),
            (false, false)
        );
    }

    #[test]
    fn ownership_moving_to_volume_ends_brightness_first() {
        // Both HUDs on the left; brightness owned the edge while volume's
        // edge hover was off. Turning it on hands the edge to volume.
        let before = config(HudSide::Left, HudSide::Left, false, true);
        let after = config(HudSide::Left, HudSide::Left, true, true);
        let previous = edge_hits(before, AT_LEFT, PRIMARY, false);
        assert_eq!(previous, (false, true));
        let next = edge_hits(after, AT_LEFT, PRIMARY, false);
        assert_eq!(
            ordered_hover_transitions((Some(previous.0), Some(previous.1)), next),
            [Some((Hud::Brightness, false)), Some((Hud::Volume, true))]
        );
    }

    #[test]
    fn leaving_the_mixer_minds_the_volume_side() {
        // An open mixer against the left edge, vertically centred.
        let mixer = (0, 442, 250, 196);
        let left = config(HudSide::Left, HudSide::Right, true, true);
        let right = config(HudSide::Right, HudSide::Right, true, true);
        let monitor = Some(PRIMARY);
        // On the mixer it never closes, whichever side volume is on.
        for config in [left, right] {
            assert!(!left_the_mixer(config, mixer, (100, 540), monitor));
        }
        // Volume on the left: its edge keeps the hover, the right doesn't.
        assert!(!left_the_mixer(left, mixer, (0, 100), monitor));
        assert!(left_the_mixer(left, mixer, AT_RIGHT, monitor));
        // Moved to the right while the mixer is open: the right edge keeps
        // the hover and the left one no longer does.
        assert!(!left_the_mixer(right, mixer, AT_RIGHT, monitor));
        assert!(left_the_mixer(right, mixer, (0, 100), monitor));
        // Off both the mixer and the edge, it closes on either side.
        assert!(left_the_mixer(left, mixer, MIDDLE, monitor));
        assert!(left_the_mixer(right, mixer, MIDDLE, monitor));
    }

    #[test]
    fn leaving_the_mixer_minds_the_monitor() {
        let mixer = (0, 442, 250, 196);
        let left = config(HudSide::Left, HudSide::Right, true, true);
        let right = config(HudSide::Right, HudSide::Right, true, true);
        // A neighbouring monitor is not the volume HUD's edge.
        assert!(left_the_mixer(left, mixer, (-5, 540), Some(PRIMARY)));
        assert!(left_the_mixer(right, mixer, (1925, 540), Some(PRIMARY)));
        // Negative virtual-desktop coordinates.
        let negative = (-1920, -200, 1920, 1080);
        let off_mixer = (-1, 0, 1, 1);
        assert!(!left_the_mixer(right, off_mixer, (-1, 300), Some(negative)));
        assert!(left_the_mixer(right, off_mixer, (5, 300), Some(negative)));
        // Without a monitor only the mixer counts, as before.
        assert!(left_the_mixer(left, mixer, (0, 100), None));
        assert!(!left_the_mixer(left, mixer, (100, 540), None));
    }

    #[test]
    fn stored_hover_states_read_back() {
        assert_eq!(reported(-1), None);
        assert_eq!(reported(0), Some(false));
        assert_eq!(reported(1), Some(true));
        assert_eq!(reported(2), None);
    }

    // These use a local cell: the global one is shared with every test
    // that saves settings, so asserting on it would be racy.
    #[test]
    fn a_new_cell_holds_the_default_layout() {
        let cell = AtomicU8::new(HudConfig::DEFAULT.to_bits());
        assert_eq!(load_config(&cell), HudConfig::DEFAULT);
    }

    #[test]
    fn storing_reports_only_real_changes() {
        let cell = AtomicU8::new(HudConfig::DEFAULT.to_bits());
        assert!(!store_config(&cell, HudConfig::DEFAULT));
        let moved = HudConfig {
            volume_side: HudSide::Right,
            ..HudConfig::DEFAULT
        };
        assert!(store_config(&cell, moved));
        assert_eq!(load_config(&cell), moved);
        assert!(!store_config(&cell, moved));
        assert!(store_config(&cell, HudConfig::DEFAULT));
        assert_eq!(load_config(&cell), HudConfig::DEFAULT);
    }

    #[test]
    fn every_config_survives_a_store_and_load() {
        let cell = AtomicU8::new(0);
        for config in every_config() {
            store_config(&cell, config);
            assert_eq!(load_config(&cell), config);
        }
    }

    #[test]
    fn unrelated_settings_do_not_change_the_published_config() {
        let cell = AtomicU8::new(HudConfig::DEFAULT.to_bits());
        let unrelated = settings(&[
            ("bloom-scale", json!("1.25")),
            ("bloom-dock-enabled", json!("false")),
        ]);
        assert!(!store_config(&cell, HudConfig::from_settings(&unrelated)));
    }

    #[test]
    fn concurrent_stores_never_publish_a_mixed_config() {
        // Two writers alternate between configs that differ in every
        // field; a reader must only ever see one of them whole.
        let a = HudConfig::DEFAULT;
        let b = HudConfig::from_bits(!a.to_bits() & 0b11_1111);
        let cell = std::sync::Arc::new(AtomicU8::new(a.to_bits()));
        let writers: Vec<_> = [a, b]
            .into_iter()
            .map(|config| {
                let cell = cell.clone();
                std::thread::spawn(move || {
                    for _ in 0..10_000 {
                        store_config(&cell, config);
                    }
                })
            })
            .collect();
        for _ in 0..10_000 {
            let seen = load_config(&cell);
            assert!(seen == a || seen == b, "{seen:?}");
        }
        for writer in writers {
            writer.join().unwrap();
        }
    }
}
