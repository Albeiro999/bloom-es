//! The user's calendars, read from the private `.ics` address that Google, Outlook
//! and iCloud give for each one. Only read: there are no accounts and no permissions.
//!
//! An address is a key: who has it sees the whole agenda. They live in a file of
//! their own, encrypted for this Windows user, and never in the settings, so they
//! don't reach an export, a profile or a report; and no error says one.
//! The events are only kept in memory.

use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use windows::core::{s, PCSTR};
use windows::Win32::Globalization::{
    ucal_clear, ucal_close, ucal_getCanonicalTimeZoneID, ucal_getMillis,
    ucal_getTimeZoneIDForWindowsID, ucal_open, ucal_setDateTime, UErrorCode, UCAL_GREGORIAN,
};

const REFRESH_EVERY: Duration = Duration::from_secs(15 * 60);
const TIMEOUT: Duration = Duration::from_secs(20);
const USER_AGENT: &str = concat!("BloomPlus/", env!("CARGO_PKG_VERSION"));
const MAX_CALENDARS: usize = 10;
const MAX_URL: usize = 2048;
const MAX_BYTES: usize = 20 * 1024 * 1024;
/// The most that is asked for at once: a year and what shows around it.
const MAX_RANGE_MS: i64 = 400 * DAY_MS;
const MAX_ANSWER: usize = 2000;
/// Where a series stops being followed: five centuries of a daily one.
const MAX_PERIODS: i64 = 200_000;

const DAY: i64 = 24 * 60 * 60;
const DAY_MS: i64 = DAY * 1000;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct CalendarEvent {
    pub id: String,
    pub title: String,
    pub start_ms: i64,
    /// Not included: an event of one day ends at the next midnight.
    pub end_ms: i64,
    pub all_day: bool,
    pub location: Option<String>,
    /// Where to join it, only for the services Bloom knows.
    pub meeting_url: Option<String>,
    /// Which of the saved addresses it comes from.
    pub source_index: usize,
}

// Dates and time zones

/// Days since 1970 of a date of the Gregorian calendar.
fn day_of(year: i64, month: i64, day: i64) -> i64 {
    // The year starts in March, so the leap day comes last.
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let year_of_era = year.rem_euclid(400);
    let day_of_year = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    era * 146_097 + year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year - 719_468
}

/// The date of a day since 1970, as (year, month, day).
fn date_of(day: i64) -> (i64, i64, i64) {
    let day = day + 719_468;
    let era = day.div_euclid(146_097);
    let of_era = day.rem_euclid(146_097);
    let year = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * year + year / 4 - year / 100);
    let month = (5 * of_year + 2) / 153;
    let day = of_year - (153 * month + 2) / 5 + 1;
    let month = if month < 10 { month + 3 } else { month - 9 };
    (year + era * 400 + i64::from(month <= 2), month, day)
}

/// 0 for Monday.
fn weekday_of(day: i64) -> i64 {
    (day + 3).rem_euclid(7)
}

fn month_length(year: i64, month: i64) -> i64 {
    let next = if month == 12 {
        day_of(year + 1, 1, 1)
    } else {
        day_of(year, month + 1, 1)
    };
    next - day_of(year, month, 1)
}

#[derive(Clone, Debug, PartialEq)]
enum Zone {
    Utc,
    /// This PC's: whole days, and times without a zone.
    Local,
    /// By the name ICU knows it.
    Named(String),
    /// Seconds ahead of UTC.
    Fixed(i64),
}

/// A date and time as the calendar writes it.
#[derive(Clone, Debug, PartialEq)]
struct Moment {
    /// Since 1970.
    day: i64,
    /// Since midnight; `None` for a whole day.
    seconds: Option<i64>,
    zone: Zone,
}

/// One zone of ICU, the time zone library that comes with Windows.
struct IcuZone(*mut *mut core::ffi::c_void);

impl IcuZone {
    /// `None` is this PC's.
    fn open(name: Option<&str>) -> Option<Self> {
        let name: Option<Vec<u16>> = name.map(|name| name.encode_utf16().collect());
        let (start, length) = name
            .as_ref()
            .map_or((std::ptr::null(), 0), |name| (name.as_ptr(), name.len()));
        let mut status = UErrorCode(0);
        let calendar =
            unsafe { ucal_open(start, length as i32, s!("en"), UCAL_GREGORIAN, &mut status) };
        (status.0 <= 0 && !calendar.is_null()).then_some(Self(calendar))
    }

    fn milliseconds(&self, day: i64, seconds: i64) -> Option<i64> {
        let (year, month, day) = date_of(day);
        let mut status = UErrorCode(0);
        let milliseconds = unsafe {
            ucal_clear(self.0);
            ucal_setDateTime(
                self.0,
                i32::try_from(year).ok()?,
                month as i32 - 1,
                day as i32,
                (seconds / 3600) as i32,
                (seconds / 60 % 60) as i32,
                (seconds % 60) as i32,
                &mut status,
            );
            ucal_getMillis(self.0.cast(), &mut status)
        };
        (status.0 <= 0).then_some(milliseconds as i64)
    }
}

impl Drop for IcuZone {
    fn drop(&mut self) {
        unsafe { ucal_close(self.0) };
    }
}

/// Turns moments into milliseconds since 1970, opening each zone once.
#[derive(Default)]
struct Clock(HashMap<Option<String>, Option<IcuZone>>);

impl Clock {
    fn at(&mut self, day: i64, seconds: i64, zone: &Zone) -> i64 {
        let utc = (day * DAY + seconds) * 1000;
        let name = match zone {
            Zone::Utc => return utc,
            Zone::Fixed(ahead) => return utc - ahead * 1000,
            Zone::Local => None,
            Zone::Named(name) => Some(name.clone()),
        };
        self.0
            .entry(name)
            .or_insert_with_key(|name| IcuZone::open(name.as_deref()))
            .as_ref()
            .and_then(|zone| zone.milliseconds(day, seconds))
            .unwrap_or(utc)
    }

    fn milliseconds(&mut self, moment: &Moment) -> i64 {
        self.at(moment.day, moment.seconds.unwrap_or(0), &moment.zone)
    }
}

/// The name ICU gives a zone, from the one in the calendar: `America/La_Paz` in
/// Google and iCloud, `SA Western Standard Time` in Outlook, and some programs put
/// a path before it. `None` when it isn't one.
fn known_zone(name: &str) -> Option<String> {
    type Ask<'a> = &'a dyn Fn(&[u16], &mut [u16], &mut UErrorCode) -> i32;
    let ask = |ask: Ask, name: &str| {
        let name: Vec<u16> = name.encode_utf16().collect();
        let (mut found, mut status) = ([0u16; 128], UErrorCode(0));
        let length = usize::try_from(ask(&name, &mut found, &mut status)).ok()?;
        (status.0 <= 0 && length > 0)
            .then(|| found.get(..length).map(String::from_utf16_lossy))
            .flatten()
    };
    let canonical = |name: &[u16], found: &mut [u16], status: &mut UErrorCode| unsafe {
        let mut known = 0;
        let length = ucal_getCanonicalTimeZoneID(
            name.as_ptr(),
            name.len() as i32,
            found.as_mut_ptr(),
            found.len() as i32,
            &mut known,
            status,
        );
        if known == 0 {
            0
        } else {
            length
        }
    };
    let from_windows = |name: &[u16], found: &mut [u16], status: &mut UErrorCode| unsafe {
        ucal_getTimeZoneIDForWindowsID(
            name.as_ptr(),
            name.len() as i32,
            PCSTR::null(),
            found.as_mut_ptr(),
            found.len() as i32,
            status,
        )
    };
    let mut rest = Some(name.trim().trim_start_matches('/'));
    while let Some(name) = rest.filter(|name| !name.is_empty()) {
        if let Some(found) = ask(&canonical, name).or_else(|| ask(&from_windows, name)) {
            return Some(found);
        }
        rest = name.split_once('/').map(|(_, rest)| rest);
    }
    None
}

// The file

struct Property {
    name: String,
    parameters: Vec<(String, String)>,
    value: String,
}

/// Its lines, with the ones cut at 75 characters whole again.
fn unfold(text: &str) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    for line in text.split('\n') {
        let line = line.strip_suffix('\r').unwrap_or(line);
        match (line.strip_prefix([' ', '\t']), lines.last_mut()) {
            (Some(rest), Some(last)) => last.push_str(rest),
            _ => lines.push(line.to_string()),
        }
    }
    lines
}

/// `NAME;PARAMETER="a:b";OTHER=c:value`. What is between quotes separates nothing.
fn property(line: &str) -> Option<Property> {
    let mut quoted = false;
    let mut marks = Vec::new();
    let mut end = None;
    for (at, c) in line.char_indices() {
        match c {
            '"' => quoted = !quoted,
            ';' if !quoted => marks.push(at),
            ':' if !quoted => {
                end = Some(at);
                break;
            }
            _ => {}
        }
    }
    let end = end?;
    marks.push(end);
    let parameters = marks
        .windows(2)
        .filter_map(|pair| line[pair[0] + 1..pair[1]].split_once('='))
        .map(|(name, value)| (name.to_ascii_uppercase(), value.trim_matches('"').into()))
        .collect();
    Some(Property {
        name: line[..marks[0]].to_ascii_uppercase(),
        parameters,
        value: line[end + 1..].to_string(),
    })
}

impl Property {
    fn parameter(&self, name: &str) -> Option<&str> {
        self.parameters
            .iter()
            .find(|(known, _)| known == name)
            .map(|(_, value)| value.as_str())
    }

    /// The text without its escapes, or `None` when there is nothing in it.
    fn text(&self) -> Option<String> {
        let mut text = String::with_capacity(self.value.len());
        let mut chars = self.value.chars();
        while let Some(c) = chars.next() {
            match c {
                '\\' => match chars.next() {
                    Some('n' | 'N') => text.push('\n'),
                    Some(c) => text.push(c),
                    None => {}
                },
                c => text.push(c),
            }
        }
        let text = text.trim();
        (!text.is_empty()).then(|| text.to_string())
    }

    fn moments(&self, offsets: &HashMap<String, i64>) -> Vec<Moment> {
        let zone = self.parameter("TZID").map(|name| {
            known_zone(name)
                .map(Zone::Named)
                .or_else(|| offsets.get(name).copied().map(Zone::Fixed))
                .unwrap_or(Zone::Local)
        });
        let zone = zone.unwrap_or(Zone::Local);
        let moments = self.value.split(',');
        moments.filter_map(|text| moment(text, &zone)).collect()
    }
}

/// `20261228`, `20261228T150000` in `zone`, or `20261228T150000Z`.
fn moment(text: &str, zone: &Zone) -> Option<Moment> {
    let text = text.trim();
    let (date, time) = match text.split_once('T') {
        Some((date, time)) => (date, Some(time)),
        None => (text, None),
    };
    let number = |text: &str, from: usize, to: usize| -> Option<i64> {
        let digits = text.get(from..to)?;
        digits
            .bytes()
            .all(|c| c.is_ascii_digit())
            .then(|| digits.parse().ok())?
    };
    let (year, month, day) = (
        number(date, 0, 4)?,
        number(date, 4, 6)?,
        number(date, 6, 8)?,
    );
    if !(1..=12).contains(&month) || !(1..=month_length(year, month)).contains(&day) {
        return None;
    }
    let seconds = match time {
        Some(time) => {
            Some(number(time, 0, 2)? * 3600 + number(time, 2, 4)? * 60 + number(time, 4, 6)?)
        }
        None => None,
    };
    let zone = match time {
        Some(time) if time.ends_with('Z') => Zone::Utc,
        Some(_) => zone.clone(),
        None => Zone::Local,
    };
    Some(Moment {
        day: day_of(year, month, day),
        seconds,
        zone,
    })
}

/// `P1D`, `PT1H30M`, `P2W`: in seconds.
fn duration(text: &str) -> Option<i64> {
    let mut seconds = 0;
    let mut number = String::new();
    for c in text
        .trim()
        .trim_start_matches('+')
        .strip_prefix('P')?
        .chars()
    {
        let unit = match c {
            'T' => continue,
            '0'..='9' => {
                number.push(c);
                continue;
            }
            'W' => 7 * DAY,
            'D' => DAY,
            'H' => 3600,
            'M' => 60,
            'S' => 1,
            _ => return None,
        };
        let count = std::mem::take(&mut number).parse::<i64>().ok()?;
        seconds += count.checked_mul(unit)?;
    }
    Some(seconds)
}

/// What each zone of the file is ahead of UTC, for the ones with a name of their own.
// shortcut: their summer time is left out, read their DAYLIGHT part if someone has one.
fn zone_offsets(lines: &[String]) -> HashMap<String, i64> {
    let mut offsets = HashMap::new();
    let (mut zone, mut standard) = (None, false);
    for line in lines {
        match line.trim_end() {
            "BEGIN:VTIMEZONE" => zone = None,
            "BEGIN:STANDARD" => standard = true,
            "END:STANDARD" => standard = false,
            line if line.starts_with("TZID") => zone = property(line).map(|p| p.value),
            line if standard && line.starts_with("TZOFFSETTO") => {
                let ahead = property(line).and_then(|p| {
                    let (sign, digits) = p.value.split_at_checked(1)?;
                    let number = |from, to| digits.get(from..to)?.parse::<i64>().ok();
                    let ahead = number(0, 2)? * 3600 + number(2, 4)? * 60;
                    Some(if sign == "-" { -ahead } else { ahead })
                });
                if let (Some(zone), Some(ahead)) = (&zone, ahead) {
                    offsets.insert(String::clone(zone), ahead);
                }
            }
            _ => {}
        }
    }
    offsets
}

// Series

#[derive(Clone, Copy, Debug, PartialEq)]
enum Frequency {
    Daily,
    Weekly,
    Monthly,
    Yearly,
}

#[derive(Clone, Debug, PartialEq)]
struct Rule {
    frequency: Frequency,
    interval: i64,
    count: Option<usize>,
    until: Option<Moment>,
    /// Days of the week, with which one of the month (0: all; -1: the last one).
    week_days: Vec<(i64, i64)>,
    month_days: Vec<i64>,
    months: Vec<i64>,
    /// Which ones of each period, from 1, or from the end when negative.
    positions: Vec<i64>,
    /// The day a week starts.
    week_start: i64,
}

fn week_day(name: &str) -> Option<i64> {
    ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]
        .iter()
        .position(|known| *known == name)
        .map(|day| day as i64)
}

/// `None` for a series Bloom doesn't follow, of hours or minutes.
fn rule(text: &str) -> Option<Rule> {
    let parts: HashMap<String, &str> = text
        .split(';')
        .filter_map(|part| part.split_once('='))
        .map(|(name, value)| (name.trim().to_ascii_uppercase(), value.trim()))
        .collect();
    let get = |name: &str| parts.get(name).copied();
    let numbers = |name: &str| -> Vec<i64> {
        get(name)
            .map(|list| list.split(',').filter_map(|n| n.trim().parse().ok()))
            .into_iter()
            .flatten()
            .collect()
    };
    Some(Rule {
        frequency: match get("FREQ")? {
            "DAILY" => Frequency::Daily,
            "WEEKLY" => Frequency::Weekly,
            "MONTHLY" => Frequency::Monthly,
            "YEARLY" => Frequency::Yearly,
            _ => return None,
        },
        interval: get("INTERVAL")
            .and_then(|n| n.parse().ok())
            .unwrap_or(1)
            .clamp(1, 1000),
        count: get("COUNT").and_then(|n| n.parse().ok()),
        until: get("UNTIL").and_then(|text| moment(text, &Zone::Local)),
        week_days: get("BYDAY")
            .map(|list| list.split(','))
            .into_iter()
            .flatten()
            .filter_map(|day| {
                let (which, day) = day.trim().split_at_checked(day.trim().len() - 2)?;
                let which = if which.is_empty() {
                    0
                } else {
                    which.parse().ok()?
                };
                Some((which, week_day(day)?))
            })
            .collect(),
        month_days: numbers("BYMONTHDAY"),
        months: numbers("BYMONTH"),
        positions: numbers("BYSETPOS"),
        week_start: get("WKST").and_then(week_day).unwrap_or(0),
    })
}

/// The days of a month the rule names, or the one the series started on.
fn days_in_month(rule: &Rule, month: i64, started: i64) -> Vec<i64> {
    let (year, month) = (month.div_euclid(12), month.rem_euclid(12) + 1);
    let (first, length) = (day_of(year, month, 1), month_length(year, month));
    // From the end when negative. The ones this month doesn't have are left out.
    let day = |number: i64| {
        let number = if number < 0 {
            length + number
        } else {
            number - 1
        };
        (0..length).contains(&number).then_some(first + number)
    };
    if !rule.week_days.is_empty() {
        let found = rule.week_days.iter().flat_map(|&(which, weekday)| {
            let days: Vec<i64> = (first..first + length)
                .filter(|&day| weekday_of(day) == weekday)
                .collect();
            match which {
                0 => days,
                _ => pick(&days, which).into_iter().collect(),
            }
        });
        // Together they are "Friday the 13th".
        let named: Vec<i64> = rule.month_days.iter().filter_map(|&n| day(n)).collect();
        return found
            .filter(|day| rule.month_days.is_empty() || named.contains(day))
            .collect();
    }
    if rule.month_days.is_empty() {
        return day(date_of(started).2).into_iter().collect();
    }
    rule.month_days.iter().filter_map(|&n| day(n)).collect()
}

/// The one at `position`, from 1, or from the end when negative.
fn pick(days: &[i64], position: i64) -> Option<i64> {
    let index = if position < 0 {
        days.len() as i64 + position
    } else {
        position - 1
    };
    days.get(usize::try_from(index).ok()?).copied()
}

/// The days of a series between `from` and `to`, in order.
fn series(rule: &Rule, started: i64, from: i64, to: i64) -> Vec<i64> {
    let (year, month, _) = date_of(started);
    let week = started - (weekday_of(started) - rule.week_start).rem_euclid(7);
    let in_months = |day: &i64| rule.months.is_empty() || rule.months.contains(&date_of(*day).1);
    let mut left = rule.count.unwrap_or(usize::MAX);
    let mut found = Vec::new();
    for period in 0..MAX_PERIODS {
        let ahead = period * rule.interval;
        // The first day it can have, and the ones it has.
        let (first, mut days) = match rule.frequency {
            Frequency::Daily => {
                let day = started + ahead;
                let named = rule.week_days.is_empty()
                    || rule.week_days.iter().any(|&(_, d)| d == weekday_of(day));
                (day, if named { vec![day] } else { Vec::new() })
            }
            Frequency::Weekly => {
                let first = week + ahead * 7;
                let days = if rule.week_days.is_empty() {
                    vec![started + ahead * 7]
                } else {
                    (first..first + 7)
                        .filter(|&day| rule.week_days.iter().any(|&(_, d)| d == weekday_of(day)))
                        .collect()
                };
                (first, days)
            }
            Frequency::Monthly => {
                let month = year * 12 + month - 1 + ahead;
                let first = day_of(month.div_euclid(12), month.rem_euclid(12) + 1, 1);
                (first, days_in_month(rule, month, started))
            }
            Frequency::Yearly => {
                let year = year + ahead;
                let days = if rule.months.is_empty() {
                    days_in_month(rule, year * 12 + month - 1, started)
                } else {
                    let months = rule.months.iter().filter(|month| (1..=12).contains(*month));
                    months
                        .flat_map(|month| days_in_month(rule, year * 12 + month - 1, started))
                        .collect()
                };
                (day_of(year, 1, 1), days)
            }
        };
        if first > to {
            break;
        }
        days.retain(in_months);
        days.sort_unstable();
        days.dedup();
        if !rule.positions.is_empty() {
            let mut picked: Vec<i64> = rule
                .positions
                .iter()
                .filter_map(|&position| pick(&days, position))
                .collect();
            picked.sort_unstable();
            picked.dedup();
            days = picked;
        }
        for day in days.into_iter().filter(|&day| day >= started) {
            if left == 0 || day > to {
                return found;
            }
            left -= 1;
            if day >= from {
                found.push(day);
            }
        }
    }
    found
}

// Events

#[derive(Clone, Debug)]
struct Event {
    uid: String,
    title: String,
    location: Option<String>,
    meeting_url: Option<String>,
    start: Moment,
    /// Days when it takes whole ones, otherwise milliseconds.
    length: i64,
    rule: Option<Rule>,
    /// Days of the series it doesn't happen.
    except: Vec<Moment>,
    /// The day of the series this one takes the place of.
    replaces: Option<Moment>,
    cancelled: bool,
}

fn event(
    properties: &[Property],
    offsets: &HashMap<String, i64>,
    clock: &mut Clock,
) -> Option<Event> {
    let get = |name: &str| properties.iter().find(|p| p.name == name);
    let text = |name: &str| get(name).and_then(Property::text);
    let first = |name: &str| get(name).and_then(|p| p.moments(offsets).into_iter().next());
    let start = first("DTSTART")?;
    let end = first("DTEND");
    let lasts = get("DURATION").and_then(|p| duration(&p.value));
    let length = if start.seconds.is_none() {
        end.map(|end| end.day - start.day)
            .or(lasts.map(|seconds| seconds / DAY))
            .unwrap_or(1)
            .max(1)
    } else {
        end.map(|end| clock.milliseconds(&end) - clock.milliseconds(&start))
            .or(lasts.map(|seconds| seconds * 1000))
            .unwrap_or(0)
            .max(0)
    };
    // The fields made for it first: a description can have other links too.
    let links = [
        "X-GOOGLE-CONFERENCE",
        "X-MICROSOFT-SKYPETEAMSMEETINGURL",
        "CONFERENCE",
        "URL",
        "LOCATION",
        "DESCRIPTION",
        "X-ALT-DESC",
    ];
    Some(Event {
        uid: text("UID").unwrap_or_default(),
        title: text("SUMMARY").unwrap_or_default(),
        location: text("LOCATION"),
        meeting_url: links
            .iter()
            .filter_map(|name| text(name))
            .find_map(|text| meeting_url(&text)),
        length,
        rule: get("RRULE").and_then(|p| rule(&p.value)),
        except: properties
            .iter()
            .filter(|p| p.name == "EXDATE")
            .flat_map(|p| p.moments(offsets))
            .collect(),
        replaces: first("RECURRENCE-ID"),
        cancelled: get("STATUS").is_some_and(|p| p.value.trim() == "CANCELLED"),
        start,
    })
}

fn parse(text: &str) -> Vec<Event> {
    let lines = unfold(text.trim_start_matches('\u{feff}'));
    let offsets = zone_offsets(&lines);
    let mut clock = Clock::default();
    let mut events = Vec::new();
    // The open event, and how many parts of it (its alarms) are open inside.
    let mut open: Option<(Vec<Property>, u32)> = None;
    for line in &lines {
        let line = line.trim_end();
        match &mut open {
            None if line == "BEGIN:VEVENT" => open = Some((Vec::new(), 0)),
            None => {}
            Some((_, inside)) if line.starts_with("BEGIN:") => *inside += 1,
            Some((_, inside)) if *inside > 0 => *inside -= u32::from(line.starts_with("END:")),
            Some((properties, _)) if line == "END:VEVENT" => {
                events.extend(event(properties, &offsets, &mut clock));
                open = None;
            }
            Some((properties, _)) => properties.extend(property(line)),
        }
    }
    events
}

/// The first link to join a meeting that a text has.
fn meeting_url(text: &str) -> Option<String> {
    text.match_indices("https://").find_map(|(at, _)| {
        let link = text[at..]
            .split(|c: char| c.is_whitespace() || "<>\"'\\)]}".contains(c))
            .next()?
            .trim_end_matches(['.', ',', ';'])
            .replace("&amp;", "&");
        let url = tauri::Url::parse(&link).ok()?;
        is_meeting(&url).then(|| url.to_string())
    })
}

/// Whether a link opens a meeting of a service Bloom knows, and not its help, its
/// options or its phone numbers.
fn is_meeting(url: &tauri::Url) -> bool {
    let plain = url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none();
    let Some(host) = url.host_str().filter(|_| plain) else {
        return false;
    };
    let path = url.path();
    let of = |domain: &str| {
        host.strip_suffix(domain)
            .is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))
    };
    let starts = |starts: &[&str]| starts.iter().any(|start| path.starts_with(start));
    if of("zoom.us") || of("zoomgov.com") {
        return starts(&["/j/", "/my/", "/s/", "/w/", "/wc/"]);
    }
    match host {
        "teams.microsoft.com" | "teams.live.com" => starts(&["/l/meetup-join/", "/meet/"]),
        "meet.google.com" | "meet.jit.si" | "8x8.vc" => path.len() > 1,
        _ => of("webex.com") && path.len() > 1 && host != "help.webex.com",
    }
}

/// What the calendars have between two moments, in order.
fn events_between(sources: &[Vec<Event>], from_ms: i64, to_ms: i64) -> Vec<CalendarEvent> {
    let mut clock = Clock::default();
    let mut found = Vec::new();
    for (source_index, events) in sources.iter().enumerate() {
        let replaced: HashSet<(&str, i64)> = events
            .iter()
            .filter_map(|event| {
                let day = event.replaces.as_ref()?;
                Some((event.uid.as_str(), clock.milliseconds(day)))
            })
            .collect();
        for event in events.iter().filter(|event| !event.cancelled) {
            for (start_ms, end_ms) in times(event, from_ms, to_ms, &mut clock) {
                let is_series = event.replaces.is_none();
                if is_series && replaced.contains(&(event.uid.as_str(), start_ms)) {
                    continue;
                }
                found.push(CalendarEvent {
                    id: format!("{source_index}:{}:{start_ms}", event.uid),
                    title: event.title.clone(),
                    start_ms,
                    end_ms,
                    all_day: event.start.seconds.is_none(),
                    location: event.location.clone(),
                    meeting_url: event.meeting_url.clone(),
                    source_index,
                });
            }
        }
    }
    found.sort_by(|a, b| (a.start_ms, a.end_ms, &a.id).cmp(&(b.start_ms, b.end_ms, &b.id)));
    found.truncate(MAX_ANSWER);
    found
}

/// When an event happens between two moments.
fn times(event: &Event, from_ms: i64, to_ms: i64, clock: &mut Clock) -> Vec<(i64, i64)> {
    let whole_days = event.start.seconds.is_none();
    let seconds = event.start.seconds.unwrap_or(0);
    let zone = &event.start.zone;
    let days = match &event.rule {
        None => vec![event.start.day],
        Some(rule) => {
            // A day more on each side: every zone is less than one away from UTC.
            let lasts = if whole_days {
                event.length
            } else {
                event.length / DAY_MS + 1
            };
            let from = from_ms.div_euclid(DAY_MS) - 1 - lasts;
            let until = rule.until.as_ref().map_or(i64::MAX, |until| until.day + 1);
            let to = (to_ms.div_euclid(DAY_MS) + 1).min(until);
            series(rule, event.start.day, from, to)
        }
    };
    let until = event.rule.as_ref().and_then(|rule| rule.until.as_ref());
    let until = until.map(|until| (until, clock.milliseconds(until)));
    let except: Vec<(&Moment, i64)> = event
        .except
        .iter()
        .map(|moment| (moment, clock.milliseconds(moment)))
        .collect();
    let mut found = Vec::new();
    for day in days {
        let start = clock.at(day, seconds, zone);
        let ended = until.is_some_and(|(until, until_ms)| {
            if whole_days || until.seconds.is_none() {
                day > until.day
            } else {
                start > until_ms
            }
        });
        // An exception without a time takes out the whole day.
        let skipped = except
            .iter()
            .any(|(moment, ms)| *ms == start || (moment.seconds.is_none() && moment.day == day));
        if ended || skipped {
            continue;
        }
        let end = if whole_days {
            clock.at(day + event.length, 0, zone)
        } else {
            start + event.length
        };
        if start < to_ms && (end > from_ms || start >= from_ms) {
            found.push((start, end));
        }
    }
    found
}

// The addresses and what they answer

struct Source {
    url: String,
    events: Vec<Event>,
}

static SOURCES: Mutex<Vec<Source>> = Mutex::new(Vec::new());
/// One save or load at a time.
static URLS_FILE: Mutex<()> = Mutex::new(());
/// One refresh at a time.
static REFRESHING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static URLS_CHANGED: tokio::sync::Notify = tokio::sync::Notify::const_new();

/// The addresses as they are saved: without blanks or repeated ones, and
/// `webcal://`, which is how Apple writes them, as `https://`.
fn clean_urls(urls: Vec<String>) -> Result<Vec<String>, String> {
    let mut clean: Vec<String> = Vec::new();
    for url in urls {
        let url = url.trim();
        if url.is_empty() {
            continue;
        }
        let url = match url.split_once("://") {
            Some((scheme, rest)) if scheme.eq_ignore_ascii_case("webcal") => {
                format!("https://{rest}")
            }
            _ => url.to_string(),
        };
        let valid = url.len() <= MAX_URL
            && tauri::Url::parse(&url)
                .is_ok_and(|url| url.scheme() == "https" && url.host_str().is_some());
        if !valid {
            return Err("ERR_CALENDAR_URL".into());
        }
        if !clean.contains(&url) {
            clean.push(url);
        }
    }
    if clean.len() > MAX_CALENDARS {
        return Err("ERR_CALENDAR_LIMIT".into());
    }
    Ok(clean)
}

fn urls_path(app: &AppHandle) -> Result<PathBuf, String> {
    crate::utils::config_dir(app)
        .map(|folder| folder.join("calendar_urls.dat"))
        .map_err(|e| e.to_string())
}

fn read_urls(path: &Path) -> Result<Vec<String>, String> {
    let _one = URLS_FILE.lock().unwrap_or_else(PoisonError::into_inner);
    crate::clipboard_history::read_private(path)
}

fn write_urls(path: &Path, urls: &[String]) -> Result<(), String> {
    let _one = URLS_FILE.lock().unwrap_or_else(PoisonError::into_inner);
    crate::clipboard_history::write_private(path, urls)
}

/// The address is a secret, and it is in the text of these errors.
fn without_address(error: reqwest::Error) -> String {
    error.without_url().to_string()
}

async fn download(client: &reqwest::Client, url: &str) -> Result<String, String> {
    let response = client.get(url).send().await.map_err(without_address)?;
    let mut response = response.error_for_status().map_err(without_address)?;
    let mut body = Vec::new();
    while let Some(part) = response.chunk().await.map_err(without_address)? {
        if body.len() + part.len() > MAX_BYTES {
            return Err("The calendar is too large".into());
        }
        body.extend_from_slice(&part);
    }
    let text = String::from_utf8_lossy(&body).into_owned();
    // The page of a calendar, or the one that asks to sign in, isn't one.
    if !text.contains("BEGIN:VCALENDAR") {
        return Err("ERR_CALENDAR_FORMAT".into());
    }
    Ok(text)
}

/// Reads every calendar again. The ones that don't answer keep what they had.
/// Returns how many events there are, or the error when none answered.
async fn refresh(app: &AppHandle) -> Result<usize, String> {
    let _one = REFRESHING.lock().await;
    let path = urls_path(app)?;
    let urls = read_urls(&path)?;
    // The updater installs it too, but only once it has looked for a version.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(TIMEOUT)
        .https_only(true)
        .build()
        .map_err(without_address)?;
    let mut fresh = HashMap::new();
    let mut failed = None;
    for url in urls {
        match download(&client, &url).await {
            Ok(text) => {
                let events = tauri::async_runtime::spawn_blocking(move || parse(&text))
                    .await
                    .map_err(|e| e.to_string())?;
                fresh.insert(url, events);
            }
            Err(error) => failed = Some(error),
        }
    }
    let answered = !fresh.is_empty();
    // They may have changed meanwhile.
    let urls = read_urls(&path)?;
    let total = {
        let mut sources = SOURCES.lock().unwrap_or_else(PoisonError::into_inner);
        let mut before = std::mem::take(&mut *sources);
        *sources = urls
            .into_iter()
            .map(|url| {
                let known = before.iter_mut().find(|source| source.url == url);
                let known = known.map(|source| std::mem::take(&mut source.events));
                let events = fresh.remove(&url).or(known).unwrap_or_default();
                Source { url, events }
            })
            .collect();
        sources.iter().map(|source| source.events.len()).sum()
    };
    match failed {
        Some(error) if !answered => Err(error),
        _ => {
            let _ = app.emit_to("main", "calendar-events-updated", ());
            Ok(total)
        }
    }
}

/// Follows the calendars from now on. Without any it only waits for the first.
pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            let any = urls_path(&app)
                .and_then(|path| read_urls(&path))
                .is_ok_and(|urls| !urls.is_empty());
            if !any {
                URLS_CHANGED.notified().await;
                continue;
            }
            if let Err(error) = refresh(&app).await {
                crate::diagnostics::record("calendar_refresh", &error);
            }
            let _ = tokio::time::timeout(REFRESH_EVERY, URLS_CHANGED.notified()).await;
        }
    });
}

/// Saves the addresses and reads them soon after. Errors: `ERR_CALENDAR_URL` when one
/// isn't an `https://` or `webcal://` address, `ERR_CALENDAR_LIMIT` with too many.
#[tauri::command(async)]
pub fn set_ics_calendar_urls(app: AppHandle, urls: Vec<String>) -> Result<(), String> {
    let urls = clean_urls(urls)?;
    write_urls(&urls_path(&app)?, &urls)?;
    {
        let mut sources = SOURCES.lock().unwrap_or_else(PoisonError::into_inner);
        let mut before = std::mem::take(&mut *sources);
        *sources = urls
            .into_iter()
            .map(|url| {
                let known = before.iter_mut().find(|source| source.url == url);
                let events = known.map(|source| std::mem::take(&mut source.events));
                Source {
                    url,
                    events: events.unwrap_or_default(),
                }
            })
            .collect();
    }
    // What was taken out leaves the screen now, not when the others answer.
    let _ = app.emit_to("main", "calendar-events-updated", ());
    URLS_CHANGED.notify_one();
    Ok(())
}

#[tauri::command(async)]
pub fn get_ics_calendar_urls(app: AppHandle) -> Result<Vec<String>, String> {
    read_urls(&urls_path(&app)?)
}

/// The events that touch the time between two moments, in milliseconds since 1970.
#[tauri::command(async)]
pub fn get_calendar_events(from_ms: i64, to_ms: i64) -> Result<Vec<CalendarEvent>, String> {
    // Until the year 9999, which is as far as a calendar can write.
    if from_ms >= to_ms || !(0..=253_402_300_799_000).contains(&from_ms) {
        return Err("Invalid range".into());
    }
    let to_ms = to_ms.min(from_ms + MAX_RANGE_MS);
    let sources: Vec<Vec<Event>> = {
        let sources = SOURCES.lock().unwrap_or_else(PoisonError::into_inner);
        sources.iter().map(|source| source.events.clone()).collect()
    };
    Ok(events_between(&sources, from_ms, to_ms))
}

/// Reads the calendars now and returns how many events they have.
#[tauri::command]
pub async fn refresh_calendar_ics(app: AppHandle) -> Result<usize, String> {
    refresh(&app).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn calendar(events: &str) -> String {
        format!("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n{events}END:VCALENDAR\r\n")
    }

    fn one(lines: &str) -> Vec<Event> {
        let lines = lines.trim().replace('\n', "\r\n");
        parse(&calendar(&format!(
            "BEGIN:VEVENT\r\nUID:a\r\n{lines}\r\nEND:VEVENT\r\n"
        )))
    }

    fn utc(year: i64, month: i64, day: i64, hour: i64, minute: i64) -> i64 {
        (day_of(year, month, day) * DAY + hour * 3600 + minute * 60) * 1000
    }

    /// The starts of an event in some months, as (month, day, hour, minute) in UTC.
    fn starts(events: Vec<Event>, from: (i64, i64), to: (i64, i64)) -> Vec<(i64, i64, i64, i64)> {
        let (from, to) = (utc(from.0, from.1, 1, 0, 0), utc(to.0, to.1, 1, 0, 0));
        events_between(&[events], from, to)
            .iter()
            .map(|event| {
                let (_, month, day) = date_of(event.start_ms.div_euclid(DAY_MS));
                let minutes = event.start_ms.rem_euclid(DAY_MS) / 60_000;
                (month, day, minutes / 60, minutes % 60)
            })
            .collect()
    }

    #[test]
    fn days_and_dates_are_the_same_thing() {
        assert_eq!(day_of(1970, 1, 1), 0);
        assert_eq!(day_of(2000, 3, 1), 11_017);
        for day in (-200_000..200_000).step_by(37) {
            let (year, month, date) = date_of(day);
            assert_eq!(day_of(year, month, date), day);
        }
        assert_eq!(weekday_of(day_of(2026, 12, 28)), 0);
        assert_eq!(month_length(2028, 2), 29);
        assert_eq!(month_length(2100, 2), 28);
        assert_eq!(month_length(2026, 12), 31);
    }

    #[test]
    fn a_time_of_another_place_is_the_same_moment() {
        // UTC, and the names Google, Outlook and Evolution give the same zone.
        for start in [
            "DTSTART:20261228T190000Z",
            "DTSTART;TZID=America/La_Paz:20261228T150000",
            "DTSTART;TZID=\"SA Western Standard Time\":20261228T150000",
            "DTSTART;TZID=/freeassociation.sourceforge.net/America/La_Paz:20261228T150000",
        ] {
            let found = starts(one(start), (2026, 12), (2027, 1));
            assert_eq!(found, [(12, 28, 19, 0)], "{start}");
        }
        assert_eq!(known_zone("Mars/Olympus"), None);
        assert_eq!(known_zone(""), None);
    }

    #[test]
    fn a_zone_only_the_file_knows_uses_what_it_says() {
        let text = calendar(
            "BEGIN:VTIMEZONE\r\nTZID:Customized Time Zone\r\nBEGIN:STANDARD\r\n\
             DTSTART:16010101T000000\r\nTZOFFSETFROM:-0430\r\nTZOFFSETTO:-0430\r\n\
             END:STANDARD\r\nEND:VTIMEZONE\r\nBEGIN:VEVENT\r\nUID:a\r\n\
             DTSTART;TZID=Customized Time Zone:20261228T100000\r\nEND:VEVENT\r\n",
        );
        let found = starts(parse(&text), (2026, 12), (2027, 1));
        assert_eq!(found, [(12, 28, 14, 30)]);
    }

    #[test]
    fn a_series_keeps_its_hour_when_the_clocks_change() {
        // New York goes from UTC-5 to UTC-4 on 8 March 2026.
        let events = one("DTSTART;TZID=America/New_York:20260306T090000\n\
             DTEND;TZID=America/New_York:20260306T093000\nRRULE:FREQ=DAILY;COUNT=4");
        assert_eq!(
            starts(events, (2026, 3), (2026, 4)),
            [(3, 6, 14, 0), (3, 7, 14, 0), (3, 8, 13, 0), (3, 9, 13, 0)]
        );
    }

    #[test]
    fn a_weekly_series_has_its_days_and_its_end() {
        let events = one("DTSTART:20261201T100000Z\nDTEND:20261201T110000Z\n\
             RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261215T100000Z");
        let days: Vec<i64> = starts(events, (2026, 12), (2027, 1))
            .iter()
            .map(|start| start.1)
            .collect();
        assert_eq!(days, [1, 3, 8, 10, 15]);
        // Every two weeks, counted from the week it started in.
        let events = one("DTSTART:20261202T100000Z\nRRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE");
        let days: Vec<i64> = starts(events, (2026, 12), (2027, 1))
            .iter()
            .map(|start| start.1)
            .collect();
        assert_eq!(days, [2, 14, 16, 28, 30]);
    }

    #[test]
    fn the_times_before_the_range_count_too() {
        let events = one("DTSTART:20261001T100000Z\nRRULE:FREQ=WEEKLY;COUNT=10");
        let found = starts(events, (2026, 12), (2027, 1));
        // The tenth Thursday is on 3 December.
        assert_eq!(found, [(12, 3, 10, 0)]);
    }

    #[test]
    fn monthly_series_find_their_day() {
        let days = |rule: &str| -> Vec<(i64, i64)> {
            let events = one(&format!("DTSTART:20260113T100000Z\nRRULE:{rule}"));
            starts(events, (2026, 1), (2026, 6))
                .iter()
                .map(|start| (start.0, start.1))
                .collect()
        };
        let second_tuesday = [(1, 13), (2, 10), (3, 10), (4, 14), (5, 12)];
        assert_eq!(days("FREQ=MONTHLY;BYDAY=2TU"), second_tuesday);
        // As Outlook writes it.
        assert_eq!(days("FREQ=MONTHLY;BYDAY=TU;BYSETPOS=2"), second_tuesday);
        assert_eq!(
            days("FREQ=MONTHLY;BYDAY=-1FR"),
            [(1, 30), (2, 27), (3, 27), (4, 24), (5, 29)]
        );
        // The months without a 31st have none.
        assert_eq!(
            days("FREQ=MONTHLY;BYMONTHDAY=31"),
            [(1, 31), (3, 31), (5, 31)]
        );
        assert_eq!(
            days("FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=2"),
            [(1, 31), (2, 28)]
        );
        assert_eq!(days("FREQ=MONTHLY;INTERVAL=2"), [(1, 13), (3, 13), (5, 13)]);
    }

    #[test]
    fn birthdays_come_once_a_year() {
        let events = one("DTSTART;VALUE=DATE:19900228\nRRULE:FREQ=YEARLY");
        let found = events_between(&[events], utc(2026, 1, 1, 0, 0), utc(2027, 1, 1, 0, 0));
        assert_eq!(found.len(), 1);
        assert!(found[0].all_day);
        assert_eq!(found[0].end_ms - found[0].start_ms, DAY_MS);
        let local = Clock::default().at(day_of(2026, 2, 28), 0, &Zone::Local);
        assert_eq!(found[0].start_ms, local);
    }

    #[test]
    fn an_exception_and_a_moved_day_leave_their_place() {
        let text = calendar(
            "BEGIN:VEVENT\r\nUID:a\r\nSUMMARY:Daily\r\nDTSTART:20261201T100000Z\r\n\
             DTEND:20261201T103000Z\r\nRRULE:FREQ=DAILY;COUNT=5\r\n\
             EXDATE:20261202T100000Z\r\nEND:VEVENT\r\n\
             BEGIN:VEVENT\r\nUID:a\r\nSUMMARY:Moved\r\nRECURRENCE-ID:20261203T100000Z\r\n\
             DTSTART:20261203T150000Z\r\nDTEND:20261203T153000Z\r\nEND:VEVENT\r\n\
             BEGIN:VEVENT\r\nUID:a\r\nRECURRENCE-ID:20261204T100000Z\r\n\
             DTSTART:20261204T100000Z\r\nSTATUS:CANCELLED\r\nEND:VEVENT\r\n",
        );
        assert_eq!(
            starts(parse(&text), (2026, 12), (2027, 1)),
            [(12, 1, 10, 0), (12, 3, 15, 0), (12, 5, 10, 0)]
        );
    }

    #[test]
    fn what_started_before_the_range_and_goes_on_is_in_it() {
        let events = one("DTSTART:20261130T230000Z\nDURATION:PT2H30M");
        assert_eq!(starts(events, (2026, 12), (2027, 1)), [(11, 30, 23, 0)]);
        let ended = one("DTSTART:20261130T220000Z\nDURATION:PT2H");
        assert!(starts(ended, (2026, 12), (2027, 1)).is_empty());
        assert_eq!(duration("P1W"), Some(7 * DAY));
        assert_eq!(duration("P1DT12H"), Some(36 * 3600));
        assert_eq!(duration("1H"), None);
    }

    #[test]
    fn long_lines_escapes_and_alarms_are_read_as_they_should() {
        let events = one(
            "SUMMARY:Reuni\u{f3}n\\, con \n  todos\\; ya\nLOCATION:Sala\\n2\n\
             DTSTART:20261228T190000Z\nBEGIN:VALARM\nSUMMARY:Alarm\nDTSTART:19700101T000000Z\n\
             END:VALARM\nORGANIZER;CN=\"Ana: ventas; Bolivia\":mailto:ana@example.com",
        );
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].title, "Reuni\u{f3}n, con  todos; ya");
        assert_eq!(events[0].location.as_deref(), Some("Sala\n2"));
        let organizer = property("ORGANIZER;CN=\"Ana: ventas; Bolivia\":mailto:ana@example.com");
        let organizer = organizer.unwrap();
        assert_eq!(organizer.parameter("CN"), Some("Ana: ventas; Bolivia"));
        assert_eq!(organizer.value, "mailto:ana@example.com");
    }

    #[test]
    fn a_broken_file_is_not_the_end() {
        assert!(parse("").is_empty());
        assert!(parse("BEGIN:VEVENT\nDTSTART:2026").is_empty());
        for start in ["DTSTART:20261340T100000Z", "DTSTART:x", "SUMMARY:no start"] {
            assert!(one(start).is_empty(), "{start}");
        }
        for rule in ["BYDAY=X", "FREQ=HOURLY", "", "FREQ=MONTHLY;BYDAY=\u{f1}"] {
            let events = one(&format!("DTSTART:20261228T190000Z\nRRULE:{rule}"));
            let first = starts(events, (2026, 12), (2027, 1));
            assert_eq!(first.first(), Some(&(12, 28, 19, 0)), "{rule}");
        }
        // A rule with no days at all has an end too.
        let never = one("DTSTART:20260101T190000Z\nRRULE:FREQ=MONTHLY;BYMONTHDAY=99");
        assert!(starts(never, (2026, 1), (2027, 1)).is_empty());
    }

    #[test]
    fn only_links_to_join_a_known_service_count() {
        let found = |text: &str| meeting_url(text);
        for link in [
            "https://meet.google.com/abc-defg-hij",
            "https://us02web.zoom.us/j/123456?pwd=abc",
            "https://teams.microsoft.com/l/meetup-join/19%3ameeting_x/0?context=y",
            "https://teams.live.com/meet/9312",
            "https://acme.webex.com/meet/ana",
            "https://meet.jit.si/Bloom",
        ] {
            assert_eq!(found(link).as_deref(), Some(link));
        }
        // Among others, in the HTML of an invitation.
        let html =
            "Help: https://support.google.com/a <a href=\"https://zoom.us/j/9?a=1&amp;b=2\">";
        assert_eq!(found(html).as_deref(), Some("https://zoom.us/j/9?a=1&b=2"));
        for link in [
            "http://meet.google.com/abc",
            "https://meet.google.com.evil.example/abc",
            "https://evil.example/https/meet.google.com/abc",
            "https://meet.google.com@evil.example/abc",
            "https://evilzoom.us/j/1",
            "https://zoom.us/u/phones",
            "https://teams.microsoft.com/meetingOptions/?x=1",
            "https://meet.google.com/",
            "javascript:alert(1)",
        ] {
            assert_eq!(found(link), None, "{link}");
        }
    }

    #[test]
    fn addresses_are_checked_and_saved_encrypted() {
        let clean = clean_urls(vec![
            " webcal://p01.icloud.com/published/2/secret ".into(),
            "https://p01.icloud.com/published/2/secret".into(),
            "".into(),
        ]);
        let clean = clean.unwrap();
        assert_eq!(clean, ["https://p01.icloud.com/published/2/secret"]);
        for url in ["http://a.example/b.ics", "file:///C:/a.ics", "secret"] {
            let error = clean_urls(vec![url.into()]).unwrap_err();
            assert!(!error.contains(url));
        }
        let many = (0..=MAX_CALENDARS).map(|n| format!("https://a.example/{n}"));
        assert!(clean_urls(many.collect()).is_err());

        let path = std::env::temp_dir().join(format!("bloom-urls-{}.dat", std::process::id()));
        write_urls(&path, &clean).unwrap();
        let raw = std::fs::read(&path).unwrap();
        assert!(!raw.windows(6).any(|bytes| bytes == b"secret"));
        assert_eq!(read_urls(&path), Ok(clean));
        write_urls(&path, &[]).unwrap();
        assert!(!path.exists());
        assert_eq!(read_urls(&path), Ok(Vec::new()));
    }
}
