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

    const LEAD_IN_MS: u64 = 350;
    const HOLD_AFTER_MS: u64 = 1850;
    const MERGE_GAP_MS: u64 = 900;
    const DEFAULT_ZOOM: f64 = 1.85;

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
                last.end_ms = last.end_ms.max(end_ms);
                last.focus_x = (last.focus_x + fx) * 0.5;
                last.focus_y = (last.focus_y + fy) * 0.5;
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
    Some((nx, ny, a.clicked || b.clicked))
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
    fn merges_nearby_clicks_and_splits_distant_clicks() {
        let samples = vec![
            mk(1000, 0.2, 0.3, true),
            mk(1050, 0.2, 0.3, true),
            mk(1200, 0.2, 0.3, false),
            mk(1500, 0.4, 0.5, true),
            mk(8000, 0.8, 0.7, false),
            mk(8100, 0.8, 0.7, true),
        ];
        let regions = generate_auto_zoom_regions(&samples, 12_000);
        assert_eq!(regions.len(), 2);
        assert_eq!(regions[0].start_ms, 650);
        assert_eq!(regions[0].end_ms, 3350);
        assert!((regions[0].focus_x - 0.3).abs() < 1e-6);
        assert_eq!(regions[1].start_ms, 7750);
        assert_eq!(regions[1].end_ms, 9950);
    }

    #[test]
    fn interpolates_cursor_smoothly() {
        let samples = vec![mk(0, 0.0, 0.0, false), mk(100, 1.0, 0.5, true)];
        let (x, y, clicked) = sample_cursor_at(&samples, 50).expect("sample");
        assert!((x - 0.5).abs() < 1e-6);
        assert!((y - 0.25).abs() < 1e-6);
        assert!(clicked);
    }
}
