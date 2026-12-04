use crate::cursor_zoom::{
    generate_auto_zoom_regions, CaptionCue, ChapterMarker, CursorSample, KeystrokeEvent,
    OverlayRegion, SpeedRegion, ZoomRegion,
};
use crate::presets::StyleAppearance;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioProject {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub video_path: String,
    pub webcam_path: Option<String>,
    pub cursor_path: Option<String>,
    pub duration_ms: u64,
    pub width: u32,
    pub height: u32,
    pub trim_start_ms: u64,
    pub trim_end_ms: u64,
    pub appearance: StyleAppearance,
    pub zoom_regions: Vec<ZoomRegion>,
    pub speed_regions: Vec<SpeedRegion>,
    pub captions: Vec<CaptionCue>,
    #[serde(default)]
    pub cursor_samples: Vec<CursorSample>,
    #[serde(default)]
    pub keystrokes: Vec<KeystrokeEvent>,
    #[serde(default)]
    pub overlays: Vec<OverlayRegion>,
    #[serde(default)]
    pub chapters: Vec<ChapterMarker>,
}

impl StudioProject {
    pub fn new(
        title: String,
        video_path: String,
        webcam_path: Option<String>,
        cursor_path: Option<String>,
        duration_ms: u64,
        width: u32,
        height: u32,
        zoom_regions: Vec<ZoomRegion>,
        cursor_samples: Vec<CursorSample>,
    ) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            title,
            created_at: Utc::now().to_rfc3339(),
            video_path,
            webcam_path,
            cursor_path,
            duration_ms,
            width,
            height,
            trim_start_ms: 0,
            trim_end_ms: duration_ms,
            appearance: StyleAppearance::default(),
            zoom_regions,
            speed_regions: Vec::new(),
            captions: Vec::new(),
            cursor_samples,
            keystrokes: Vec::new(),
            overlays: Vec::new(),
            chapters: Vec::new(),
        }
    }
}

pub fn load_projects(index_path: &Path) -> Vec<StudioProject> {
    let Ok(raw) = fs::read_to_string(index_path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<StudioProject>>(&raw).unwrap_or_default()
}

pub fn save_projects(index_path: &Path, projects: &[StudioProject]) -> Result<(), String> {
    if let Some(parent) = index_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create project dir: {e}"))?;
    }
    let body =
        serde_json::to_string_pretty(projects).map_err(|e| format!("serialize projects: {e}"))?;
    fs::write(index_path, body).map_err(|e| format!("write projects: {e}"))
}

pub fn upsert_project(index_path: &Path, project: StudioProject) -> Result<StudioProject, String> {
    let mut projects = load_projects(index_path);
    if let Some(pos) = projects.iter().position(|p| p.id == project.id) {
        projects[pos] = project.clone();
    } else {
        projects.insert(0, project.clone());
    }
    projects.truncate(50);
    save_projects(index_path, &projects)?;
    Ok(project)
}

pub fn delete_project(index_path: &Path, id: &str) -> Result<bool, String> {
    let mut projects = load_projects(index_path);
    let before = projects.len();
    projects.retain(|p| p.id != id);
    if projects.len() == before {
        return Ok(false);
    }
    save_projects(index_path, &projects)?;
    Ok(true)
}

fn normalized_path_key(path: &Path) -> String {
    let canon = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let s = canon.to_string_lossy().replace('\\', "/");
    #[cfg(target_os = "windows")]
    {
        s.to_lowercase()
    }
    #[cfg(not(target_os = "windows"))]
    {
        s
    }
}

fn load_cursor_samples_file(path: &Path) -> Option<Vec<CursorSample>> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str::<Vec<CursorSample>>(&raw).ok()
}

pub fn repair_and_discover_recordings(index_path: &Path, recordings_dir: &Path) -> Vec<StudioProject> {
    let mut projects = load_projects(index_path);
    let mut changed = false;

    for proj in &mut projects {
        let mut samples = if proj.cursor_samples.is_empty() {
            let candidate = proj
                .cursor_path
                .as_deref()
                .map(PathBuf::from)
                .unwrap_or_else(|| Path::new(&proj.video_path).with_extension("cursor.json"));
            load_cursor_samples_file(&candidate).unwrap_or_default()
        } else {
            proj.cursor_samples.clone()
        };

        if let Some(last_t) = samples.last().map(|s| s.t_ms) {
            if proj.cursor_samples.is_empty() && !samples.is_empty() {
                proj.cursor_samples = samples.clone();
                changed = true;
            }
            if last_t > proj.duration_ms.saturating_add(1500) {
                proj.duration_ms = last_t;
                if proj.trim_end_ms <= 2000 || proj.trim_end_ms < last_t / 4 {
                    proj.trim_end_ms = last_t;
                }
                if proj.zoom_regions.is_empty() {
                    proj.zoom_regions = generate_auto_zoom_regions(&samples, last_t);
                }
                changed = true;
            } else if proj.trim_end_ms == 0 && proj.duration_ms > 0 {
                proj.trim_end_ms = proj.duration_ms;
                changed = true;
            }
        }
        samples.clear();
    }

    let mut known_paths: HashSet<String> = projects
        .iter()
        .map(|p| normalized_path_key(Path::new(&p.video_path)))
        .collect();

    if let Ok(entries) = fs::read_dir(recordings_dir) {
        let mut candidates: Vec<(SystemTime, PathBuf)> = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext_ok = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("mp4"))
                .unwrap_or(false);
            if !ext_ok {
                continue;
            }
            let file_name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or_default();
            if file_name.to_lowercase().ends_with("-webcam.mp4") {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if meta.len() < 4096 {
                continue;
            }
            let key = normalized_path_key(&path);
            if known_paths.contains(&key) {
                continue;
            }
            known_paths.insert(key);
            let modified = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
            candidates.push((modified, path));
        }

        candidates.sort_by(|a, b| b.0.cmp(&a.0));

        let mut discovered: Vec<StudioProject> = Vec::new();
        for (_, video_path) in candidates {
            let stem = video_path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "Recovered Take".to_string());
            let cursor_file = video_path.with_extension("cursor.json");
            let (cursor_path_opt, samples) = if cursor_file.is_file() {
                match load_cursor_samples_file(&cursor_file) {
                    Some(vec) if !vec.is_empty() => {
                        (Some(cursor_file.to_string_lossy().to_string()), vec)
                    }
                    _ => (None, Vec::new()),
                }
            } else {
                (None, Vec::new())
            };
            let webcam_file = video_path.with_file_name(format!("{stem}-webcam.mp4"));
            let webcam_path = if webcam_file.is_file() {
                Some(webcam_file.to_string_lossy().to_string())
            } else {
                None
            };
            let duration_ms = samples
                .last()
                .map(|s| s.t_ms.max(1000))
                .unwrap_or(60_000);
            let zoom_regions = generate_auto_zoom_regions(&samples, duration_ms);
            discovered.push(StudioProject::new(
                stem,
                video_path.to_string_lossy().to_string(),
                webcam_path,
                cursor_path_opt,
                duration_ms,
                1920,
                1080,
                zoom_regions,
                samples,
            ));
        }

        if !discovered.is_empty() {
            discovered.extend(projects);
            discovered.truncate(50);
            projects = discovered;
            changed = true;
        }
    }

    if changed {
        let _ = save_projects(index_path, &projects);
    }
    projects
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn round_trips_projects_cleanly() {
        let dir = env::temp_dir().join(format!("slscreen-projects-{}", Uuid::new_v4()));
        let index = dir.join("projects.json");

        let proj = StudioProject::new(
            "Demo Take".to_string(),
            "C:\\Videos\\demo.mp4".to_string(),
            None,
            None,
            15_000,
            1920,
            1080,
            Vec::new(),
            Vec::new(),
        );
        let saved = upsert_project(&index, proj.clone()).expect("save");
        assert_eq!(saved.id, proj.id);
        assert_eq!(load_projects(&index).len(), 1);
        assert!(delete_project(&index, &proj.id).expect("delete"));
        assert!(load_projects(&index).is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn repairs_truncated_duration_and_discovers_orphan_recordings() {
        let dir = env::temp_dir().join(format!("slscreen-salvage-{}", Uuid::new_v4()));
        let rec_dir = dir.join("recordings");
        fs::create_dir_all(&rec_dir).expect("mkdir");
        let index = dir.join("projects.json");

        let existing_video = rec_dir.join("SLScreen-20260410-120000.mp4");
        fs::write(&existing_video, vec![0u8; 8192]).expect("write existing mp4");
        let existing_cursor = existing_video.with_extension("cursor.json");
        let samples = vec![
            CursorSample {
                t_ms: 0,
                x: 100,
                y: 100,
                norm_x: 0.1,
                norm_y: 0.1,
                clicked: false,
            },
            CursorSample {
                t_ms: 180_000,
                x: 960,
                y: 540,
                norm_x: 0.5,
                norm_y: 0.5,
                clicked: true,
            },
        ];
        fs::write(
            &existing_cursor,
            serde_json::to_string(&samples).expect("json"),
        )
        .expect("write cursor");

        let mut broken = StudioProject::new(
            "Truncated 3m Take".to_string(),
            existing_video.to_string_lossy().to_string(),
            None,
            Some(existing_cursor.to_string_lossy().to_string()),
            1_000,
            1920,
            1080,
            Vec::new(),
            Vec::new(),
        );
        broken.trim_end_ms = 1_000;
        upsert_project(&index, broken.clone()).expect("upsert broken");

        let orphan_video = rec_dir.join("SLScreen-20260410-130000.mp4");
        fs::write(&orphan_video, vec![1u8; 8192]).expect("write orphan mp4");
        let orphan_webcam = rec_dir.join("SLScreen-20260410-130000-webcam.mp4");
        fs::write(&orphan_webcam, vec![2u8; 8192]).expect("write orphan webcam");
        let orphan_cursor = orphan_video.with_extension("cursor.json");
        fs::write(
            &orphan_cursor,
            serde_json::to_string(&samples).expect("json"),
        )
        .expect("write orphan cursor");

        let recovered = repair_and_discover_recordings(&index, &rec_dir);
        assert_eq!(recovered.len(), 2);

        let fixed = recovered.iter().find(|p| p.id == broken.id).expect("fixed");
        assert_eq!(fixed.duration_ms, 180_000);
        assert_eq!(fixed.trim_end_ms, 180_000);
        assert_eq!(fixed.cursor_samples.len(), 2);

        let found = recovered
            .iter()
            .find(|p| p.video_path == orphan_video.to_string_lossy())
            .expect("orphan discovered");
        assert_eq!(found.duration_ms, 180_000);
        assert_eq!(
            found.webcam_path.as_deref(),
            Some(orphan_webcam.to_string_lossy().as_ref())
        );

        let _ = fs::remove_dir_all(&dir);
    }
}
