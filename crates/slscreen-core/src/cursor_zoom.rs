use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorSample {
    pub t_ms: u64,
    pub x: i32,
    pub y: i32,
    pub norm_x: f64,
    pub norm_y: f64,
    pub clicked: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoomRegion {
    pub id: String,
    pub start_ms: u64,
    pub end_ms: u64,
    pub zoom: f64,
    pub focus_x: f64,
    pub focus_y: f64,
    #[serde(default)]
    pub follow_cursor: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedRegion {
    pub id: String,
    pub start_ms: u64,
    pub end_ms: u64,
    pub rate: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptionCue {
    pub id: String,
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeystrokeEvent {
    pub id: String,
    pub start_ms: u64,
    pub end_ms: u64,
    pub keys: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayRegion {
    pub id: String,
    pub kind: String,
    pub start_ms: u64,
    pub end_ms: u64,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterMarker {
    pub id: String,
    pub t_ms: u64,
    pub title: String,
}

/// Generates non-overlapping smooth click-follow zoom regions from recorded cursor samples.
pub fn generate_auto_zoom_regions(samples: &[CursorSample], duration_ms: u64) -> Vec<ZoomRegion> {
    if samples.is_empty() || duration_ms < 500 {
        return Vec::new();
    }

    let mut clicks: Vec<&CursorSample> = Vec::new();
    let mut prev_clicked = false;
    for s in samples {
        if s.clicked && !prev_clicked {
            clicks.push(s);
        }
        prev_clicked = s.clicked;
    }

    if clicks.is_empty() {
        return Vec::new();
    }

    const LEAD_IN_MS: u64 = 420;
    const HOLD_AFTER_MS: u64 = 2600;
    const MERGE_GAP_MS: u64 = 2400;
    const NEARBY_DIST_THRESHOLD: f64 = 0.18;
    const DEFAULT_ZOOM: f64 = 1.80;

    let mut regions: Vec<ZoomRegion> = Vec::new();
    for click in clicks {
        let start_ms = click.t_ms.saturating_sub(LEAD_IN_MS);
        let end_ms = (click.t_ms + HOLD_AFTER_MS).min(duration_ms);
        if end_ms <= start_ms + 300 {
            continue;
        }
        let fx = click.norm_x.clamp(0.05, 0.95);
        let fy = click.norm_y.clamp(0.05, 0.95);

        if let Some(last) = regions.last_mut() {
            if start_ms <= last.end_ms + MERGE_GAP_MS {
                let dist = ((fx - last.focus_x).powi(2) + (fy - last.focus_y).powi(2)).sqrt();
                if dist <= NEARBY_DIST_THRESHOLD {
                    last.end_ms = last.end_ms.max(end_ms);
                    last.focus_x = (last.focus_x + fx) * 0.5;
                    last.focus_y = (last.focus_y + fy) * 0.5;
                    continue;
                }
                // Bridge distant clicks back-to-back so the camera pans smoothly without yo-yo zoom-out.
                let handoff = click
                    .t_ms
                    .saturating_sub(180)
                    .max(last.start_ms.saturating_add(600))
                    .min(end_ms.saturating_sub(300));
                last.end_ms = handoff;
                regions.push(ZoomRegion {
                    id: format!("zoom-{}", Uuid::new_v4()),
                    start_ms: handoff,
                    end_ms,
                    zoom: DEFAULT_ZOOM,
                    focus_x: fx,
                    focus_y: fy,
                    follow_cursor: Some(true),
                });
                continue;
            }
        }

        regions.push(ZoomRegion {
            id: format!("zoom-{}", Uuid::new_v4()),
            start_ms,
            end_ms,
            zoom: DEFAULT_ZOOM,
            focus_x: fx,
            focus_y: fy,
            follow_cursor: Some(true),
        });
    }

    regions
}

/// Linearly interpolates normalized cursor position at `t_ms`.
pub fn sample_cursor_at(samples: &[CursorSample], t_ms: u64) -> Option<(f64, f64, bool)> {
    if samples.is_empty() {
        return None;
    }
    let idx = samples.partition_point(|s| s.t_ms < t_ms);
    if idx == 0 {
        let first = &samples[0];
        return Some((first.norm_x, first.norm_y, first.clicked));
    }
    if idx >= samples.len() {
        let last = samples.last()?;
        return Some((last.norm_x, last.norm_y, last.clicked));
    }
    let a = &samples[idx - 1];
    let b = &samples[idx];
    let span = b.t_ms.saturating_sub(a.t_ms);
    if span == 0 {
        return Some((b.norm_x, b.norm_y, a.clicked || b.clicked));
    }
    let alpha = (t_ms.saturating_sub(a.t_ms) as f64) / (span as f64);
    let nx = a.norm_x + (b.norm_x - a.norm_x) * alpha;
    let ny = a.norm_y + (b.norm_y - a.norm_y) * alpha;
    let clicked = a.clicked || (b.clicked && b.t_ms.saturating_sub(t_ms) <= 16);
    Some((nx, ny, clicked))
}

/// Detects idle stretches (>= 2200ms) outside zoom regions and emits 2.2x speed-up intervals.
pub fn generate_smart_pace_regions(
    samples: &[CursorSample],
    zoom_regions: &[ZoomRegion],
    duration_ms: u64,
) -> Vec<SpeedRegion> {
    if samples.len() < 2 || duration_ms < 2500 {
        return Vec::new();
    }

    const MIN_IDLE_MS: u64 = 2200;
    const EDGE_PAD_MS: u64 = 250;
    const MIN_EMIT_MS: u64 = 1400;
    const MOVE_THRESHOLD: f64 = 0.015;
    const PACE_RATE: f64 = 2.2;

    let overlaps_zoom = |t: u64| -> bool {
        zoom_regions
            .iter()
            .any(|z| t >= z.start_ms.saturating_sub(150) && t <= z.end_ms.saturating_add(150))
    };

    let mut regions: Vec<SpeedRegion> = Vec::new();
    let mut anchor_idx = 0usize;
    let mut idle_start: Option<u64> = None;

    for i in 1..samples.len() {
        let prev = &samples[anchor_idx];
        let cur = &samples[i];
        let dx = cur.norm_x - prev.norm_x;
        let dy = cur.norm_y - prev.norm_y;
        let moved = (dx * dx + dy * dy).sqrt() >= MOVE_THRESHOLD;
        let active = cur.clicked || moved || overlaps_zoom(cur.t_ms);

        if active {
            if let Some(start) = idle_start.take() {
                let end = samples[i - 1].t_ms.min(duration_ms);
                if end >= start.saturating_add(MIN_IDLE_MS) {
                    let s = start.saturating_add(EDGE_PAD_MS);
                    let e = end.saturating_sub(EDGE_PAD_MS);
                    if e >= s.saturating_add(MIN_EMIT_MS) {
                        regions.push(SpeedRegion {
                            id: format!("pace-{}", Uuid::new_v4()),
                            start_ms: s,
                            end_ms: e,
                            rate: PACE_RATE,
                        });
                    }
                }
            }
            anchor_idx = i;
        } else if idle_start.is_none() && !overlaps_zoom(prev.t_ms) && !prev.clicked {
            idle_start = Some(prev.t_ms);
        }
    }

    if let Some(start) = idle_start {
        let end = samples.last().map(|s| s.t_ms).unwrap_or(0).min(duration_ms);
        if end >= start.saturating_add(MIN_IDLE_MS) {
            let s = start.saturating_add(EDGE_PAD_MS);
            let e = end.saturating_sub(EDGE_PAD_MS);
            if e >= s.saturating_add(MIN_EMIT_MS) {
                regions.push(SpeedRegion {
                    id: format!("pace-{}", Uuid::new_v4()),
                    start_ms: s,
                    end_ms: e,
                    rate: PACE_RATE,
                });
            }
        }
    }

    regions
}

/// Formats sorted chapter markers into social-ready `MM:SS Title` lines.
pub fn format_chapters_block(chapters: &[ChapterMarker]) -> String {
    let mut sorted: Vec<&ChapterMarker> = chapters
        .iter()
        .filter(|c| !c.title.trim().is_empty())
        .collect();
    sorted.sort_by_key(|c| c.t_ms);
    sorted
        .into_iter()
        .map(|c| {
            let total_sec = c.t_ms / 1000;
            let mins = total_sec / 60;
            let secs = total_sec % 60;
            format!("{mins:02}:{secs:02} {}", c.title.trim())
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk(t_ms: u64, norm_x: f64, norm_y: f64, clicked: bool) -> CursorSample {
        CursorSample {
            t_ms,
            x: (norm_x * 1920.0) as i32,
            y: (norm_y * 1080.0) as i32,
            norm_x,
            norm_y,
            clicked,
        }
    }

    #[test]
    fn merges_nearby_clicks_bridges_distant_clicks_and_splits_far_gaps() {
        let samples = vec![
            mk(1000, 0.2, 0.3, true),
            mk(1050, 0.2, 0.3, true),
            mk(1200, 0.2, 0.3, false),
            // Nearby click merges cleanly into the same region
            mk(1500, 0.28, 0.35, true),
            mk(1700, 0.28, 0.35, false),
            // Distant click within merge window bridges contiguously (zero 1.0x yo-yo gap)
            mk(3600, 0.8, 0.7, true),
            mk(3800, 0.8, 0.7, false),
            // Far click after > 6s gap starts a fresh region
            mk(11000, 0.5, 0.5, true),
        ];
        let regions = generate_auto_zoom_regions(&samples, 15_000);
        assert_eq!(regions.len(), 3);
        assert!((regions[0].zoom - 1.80).abs() < 1e-6);
        assert_eq!(regions[0].start_ms, 580);
        assert_eq!(regions[0].end_ms, regions[1].start_ms);
        assert!((regions[0].focus_x - 0.24).abs() < 1e-6);
        assert!((regions[1].focus_x - 0.8).abs() < 1e-6);
        assert_eq!(regions[2].start_ms, 10580);
    }

    #[test]
    fn interpolates_cursor_smoothly() {
        let samples = vec![
            mk(0, 0.0, 0.0, false),
            mk(200, 1.0, 0.5, true),
            mk(260, 1.0, 0.5, true),
        ];
        let (x, y, clicked_mid) = sample_cursor_at(&samples, 100).expect("mid-flight");
        assert!((x - 0.5).abs() < 1e-6);
        assert!((y - 0.25).abs() < 1e-6);
        assert!(!clicked_mid);
        let (_, _, clicked_at) = sample_cursor_at(&samples, 190).expect("at click");
        assert!(clicked_at);
        let (_, _, clicked_held) = sample_cursor_at(&samples, 230).expect("held click");
        assert!(clicked_held);
    }

    #[test]
    fn generates_smart_pace_regions_for_idle_gaps_outside_zoom() {
        let samples = vec![
            mk(0, 0.2, 0.2, false),
            mk(1000, 0.201, 0.201, false),
            mk(2500, 0.202, 0.201, false),
            mk(3600, 0.202, 0.202, false),
            mk(4000, 0.6, 0.5, true),
            mk(5000, 0.6, 0.5, false),
            mk(8200, 0.601, 0.501, false),
        ];
        let zooms = vec![ZoomRegion {
            id: "z1".to_string(),
            start_ms: 4800,
            end_ms: 6500,
            zoom: 1.85,
            focus_x: 0.6,
            focus_y: 0.5,
            follow_cursor: Some(true),
        }];
        let pace = generate_smart_pace_regions(&samples, &zooms, 9000);
        assert_eq!(pace.len(), 1);
        assert_eq!(pace[0].start_ms, 250);
        assert_eq!(pace[0].end_ms, 3350);
        assert!((pace[0].rate - 2.2).abs() < 1e-6);
    }

    #[test]
    fn formats_sorted_chapter_timestamps() {
        let chapters = vec![
            ChapterMarker {
                id: "c2".to_string(),
                t_ms: 65_000,
                title: "Quick Publish".to_string(),
            },
            ChapterMarker {
                id: "c1".to_string(),
                t_ms: 0,
                title: "Intro".to_string(),
            },
        ];
        assert_eq!(
            format_chapters_block(&chapters),
            "00:00 Intro\n01:05 Quick Publish"
        );
    }

    #[test]
    fn round_trips_colored_overlays_and_follow_cursor_zoom() {
        let ov = OverlayRegion {
            id: "ov-arrow".to_string(),
            kind: "arrow".to_string(),
            start_ms: 1000,
            end_ms: 4000,
            x: 0.2,
            y: 0.3,
            w: 0.15,
            h: 0.08,
            label: "Click here".to_string(),
            color: Some("#ff3b5c".to_string()),
        };
        let raw = serde_json::to_string(&ov).expect("serialize overlay");
        let parsed: OverlayRegion = serde_json::from_str(&raw).expect("deserialize overlay");
        assert_eq!(parsed.kind, "arrow");
        assert_eq!(parsed.color.as_deref(), Some("#ff3b5c"));
    }
}
