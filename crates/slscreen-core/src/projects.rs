use crate::cursor_zoom::{
    CaptionCue, ChapterMarker, CursorSample, KeystrokeEvent, OverlayRegion, SpeedRegion, ZoomRegion,
};
use crate::presets::StyleAppearance;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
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
}
