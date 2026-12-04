use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use uuid::Uuid;

fn default_keystroke_hud() -> bool {
    true
}

fn default_keystroke_position() -> String {
    "bottom-left".to_string()
}

fn default_camera_spring() -> String {
    "balanced".to_string()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StyleAppearance {
    pub wallpaper: String,
    pub aspect_ratio: String,
    pub frame: String,
    pub padding: u32,
    pub border_radius: u32,
    pub shadow_intensity: f64,
    pub cursor_scale: f64,
    pub cursor_highlight: bool,
    pub webcam_pip: bool,
    pub webcam_roundness: f64,
    pub webcam_anchor: String,
    pub webcam_mirror: bool,
    #[serde(default)]
    pub spotlight_intensity: f64,
    #[serde(default)]
    pub cursor_trail: bool,
    #[serde(default = "default_keystroke_hud")]
    pub keystroke_hud: bool,
    #[serde(default = "default_keystroke_position")]
    pub keystroke_position: String,
    #[serde(default = "default_camera_spring")]
    pub camera_spring: String,
}

impl Default for StyleAppearance {
    fn default() -> Self {
        Self {
            wallpaper: "linear-gradient(135deg, #06233b, #06b6d4)".to_string(),
            aspect_ratio: "16:9".to_string(),
            frame: "macos-dark".to_string(),
            padding: 46,
            border_radius: 16,
            shadow_intensity: 0.72,
            cursor_scale: 1.0,
            cursor_highlight: true,
            webcam_pip: false,
            webcam_roundness: 0.25,
            webcam_anchor: "bottom-right".to_string(),
            webcam_mirror: true,
            spotlight_intensity: 0.0,
            cursor_trail: false,
            keystroke_hud: true,
            keystroke_position: "bottom-left".to_string(),
            camera_spring: "balanced".to_string(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioPreset {
    pub id: String,
    pub name: String,
    pub badge: String,
    pub built_in: bool,
    pub appearance: StyleAppearance,
}

pub fn built_in_presets() -> Vec<StudioPreset> {
    let base = StyleAppearance::default();
    vec![
        StudioPreset {
            id: "studio:crystal-aqua".to_string(),
            name: "Crystal Aqua Showcase".to_string(),
            badge: "16:9".to_string(),
            built_in: true,
            appearance: StyleAppearance {
                wallpaper: "linear-gradient(135deg, #06233b, #06b6d4)".to_string(),
                aspect_ratio: "16:9".to_string(),
                frame: "macos-dark".to_string(),
                padding: 46,
                border_radius: 16,
                shadow_intensity: 0.72,
                cursor_trail: true,
                ..base.clone()
            },
        },
        StudioPreset {
            id: "studio:reels-vertical".to_string(),
            name: "Reels / TikTok / Shorts".to_string(),
            badge: "9:16".to_string(),
            built_in: true,
            appearance: StyleAppearance {
                wallpaper: "linear-gradient(135deg, #0891b2, #3b82f6)".to_string(),
                aspect_ratio: "9:16".to_string(),
                frame: "none".to_string(),
                padding: 28,
                border_radius: 18,
                shadow_intensity: 0.65,
                spotlight_intensity: 0.32,
                cursor_trail: true,
                ..base.clone()
            },
        },
        StudioPreset {
            id: "studio:white-bento".to_string(),
            name: "Minimal White Bento".to_string(),
            badge: "16:9".to_string(),
            built_in: true,
            appearance: StyleAppearance {
                wallpaper: "linear-gradient(135deg, #f8fafc, #e2e8f0)".to_string(),
                aspect_ratio: "16:9".to_string(),
                frame: "macos-light".to_string(),
                padding: 52,
                border_radius: 14,
                shadow_intensity: 0.45,
                ..base.clone()
            },
        },
        StudioPreset {
            id: "studio:midnight-cinema".to_string(),
            name: "Deep Midnight Cinema".to_string(),
            badge: "16:9".to_string(),
            built_in: true,
            appearance: StyleAppearance {
                wallpaper: "linear-gradient(135deg, #07131c, #0e7490)".to_string(),
                aspect_ratio: "16:9".to_string(),
                frame: "none".to_string(),
                padding: 56,
                border_radius: 14,
                shadow_intensity: 0.85,
                ..base.clone()
            },
        },
        StudioPreset {
            id: "studio:raw-tutorial".to_string(),
            name: "Raw Fullscreen Tutorial".to_string(),
            badge: "16:9".to_string(),
            built_in: true,
            appearance: StyleAppearance {
                wallpaper: "#07131c".to_string(),
                aspect_ratio: "16:9".to_string(),
                frame: "none".to_string(),
                padding: 0,
                border_radius: 0,
                shadow_intensity: 0.0,
                ..base
            },
        },
    ]
}

pub fn sanitize_preset_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Preset name cannot be empty".to_string());
    }
    let cleaned: String = trimmed
        .chars()
        .filter(|c| !c.is_control())
        .take(48)
        .collect();
    if cleaned.trim().is_empty() {
        return Err("Preset name cannot be empty".to_string());
    }
    Ok(cleaned.trim().to_string())
}

pub fn load_user_presets(file_path: &Path) -> Vec<StudioPreset> {
    let Ok(raw) = fs::read_to_string(file_path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<StudioPreset>>(&raw).unwrap_or_default()
}

pub fn save_user_presets(file_path: &Path, presets: &[StudioPreset]) -> Result<(), String> {
    if let Some(parent) = file_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create preset dir: {e}"))?;
    }
    let body = serde_json::to_string_pretty(presets).map_err(|e| format!("serialize presets: {e}"))?;
    fs::write(file_path, body).map_err(|e| format!("write presets: {e}"))
}

pub fn create_user_preset(
    file_path: &Path,
    name: &str,
    appearance: StyleAppearance,
) -> Result<StudioPreset, String> {
    let clean = sanitize_preset_name(name)?;
    let mut existing = load_user_presets(file_path);
    if existing
        .iter()
        .any(|p| p.name.eq_ignore_ascii_case(&clean))
    {
        return Err(format!("Preset '{clean}' already exists"));
    }
    let preset = StudioPreset {
        id: format!("user:{}", Uuid::new_v4()),
        name: clean,
        badge: appearance.aspect_ratio.clone(),
        built_in: false,
        appearance,
    };
    existing.push(preset.clone());
    save_user_presets(file_path, &existing)?;
    Ok(preset)
}

pub fn delete_user_preset(file_path: &Path, id: &str) -> Result<bool, String> {
    let mut existing = load_user_presets(file_path);
    let before = existing.len();
    existing.retain(|p| p.id != id);
    if existing.len() == before {
        return Ok(false);
    }
    save_user_presets(file_path, &existing)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn built_in_pack_has_five_unique_presets() {
        let pack = built_in_presets();
        assert_eq!(pack.len(), 5);
        let ids: std::collections::HashSet<_> = pack.iter().map(|p| &p.id).collect();
        assert_eq!(ids.len(), 5);
        assert!(pack.iter().all(|p| p.built_in));
    }

    #[test]
    fn user_preset_crud_and_duplicate_guard() {
        let dir = env::temp_dir().join(format!("slscreen-presets-{}", Uuid::new_v4()));
        let file = dir.join("presets.json");

        let created = create_user_preset(&file, "  My Studio Look  ", StyleAppearance::default())
            .expect("create should succeed");
        assert_eq!(created.name, "My Studio Look");
        assert!(!created.built_in);

        let dup = create_user_preset(&file, "my studio look", StyleAppearance::default());
        assert!(dup.is_err());

        assert_eq!(load_user_presets(&file).len(), 1);
        assert!(delete_user_preset(&file, &created.id).expect("delete should succeed"));
        assert!(load_user_presets(&file).is_empty());

        let _ = fs::remove_dir_all(&dir);
    }
}
