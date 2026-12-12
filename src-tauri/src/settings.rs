use crate::frames::ImageFormat;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::{OnceLock, RwLock};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum SaveMode {
    #[default]
    NewFile,
    Overwrite,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum EncodingPreset {
    Ultrafast,
    Veryfast,
    #[default]
    Fast,
    Medium,
    Slow,
}

impl EncodingPreset {
    pub fn as_ffmpeg_str(self) -> &'static str {
        match self {
            EncodingPreset::Ultrafast => "ultrafast",
            EncodingPreset::Veryfast => "veryfast",
            EncodingPreset::Fast => "fast",
            EncodingPreset::Medium => "medium",
            EncodingPreset::Slow => "slow",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum PreviewFormat {
    #[default]
    Mp4,
    Mkv,
    Webm,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppSettings {
    pub ffmpeg_path: String,
    pub ffprobe_path: String,
    pub default_output_dir: String,
    pub default_save_mode: SaveMode,
    pub auto_reveal_output: bool,
    pub encoding_preset: EncodingPreset,
    pub video_crf: u8,
    pub audio_bitrate_kbps: u32,
    pub default_image_format: ImageFormat,
    pub image_quality: u8,
    pub default_preview_format: PreviewFormat,
    pub prefer_lossless_rotate: bool,
    pub auto_crop_black_bars: bool,
    /// Empty = frontend registry order.
    pub module_order: Vec<String>,
    /// Empty = none hidden.
    pub hidden_modules: Vec<String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            ffmpeg_path: String::new(),
            ffprobe_path: String::new(),
            default_output_dir: String::new(),
            default_save_mode: SaveMode::NewFile,
            auto_reveal_output: false,
            encoding_preset: EncodingPreset::Fast,
            video_crf: 18,
            audio_bitrate_kbps: 192,
            default_image_format: ImageFormat::Png,
            image_quality: 90,
            default_preview_format: PreviewFormat::Mp4,
            prefer_lossless_rotate: true,
            auto_crop_black_bars: true,
            module_order: Vec::new(),
            hidden_modules: Vec::new(),
        }
    }
}

fn dedupe_trimmed(ids: Vec<String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::with_capacity(ids.len());
    for id in ids {
        let trimmed = id.trim().to_owned();
        if trimmed.is_empty() || !seen.insert(trimmed.clone()) {
            continue;
        }
        out.push(trimmed);
    }
    out
}

impl AppSettings {
    pub fn sanitize(mut self) -> Self {
        self.ffmpeg_path = self.ffmpeg_path.trim().to_owned();
        self.ffprobe_path = self.ffprobe_path.trim().to_owned();
        self.default_output_dir = self.default_output_dir.trim().to_owned();
        self.video_crf = self.video_crf.clamp(14, 28);
        self.audio_bitrate_kbps = match self.audio_bitrate_kbps {
            0..=159 => 128,
            160..=223 => 192,
            224..=287 => 256,
            _ => 320,
        };
        self.image_quality = self.image_quality.clamp(60, 100);
        self.module_order = dedupe_trimmed(self.module_order);
        self.hidden_modules = dedupe_trimmed(self.hidden_modules);
        self
    }

    pub fn vp9_crf(&self) -> u8 {
        self.video_crf.saturating_add(6).clamp(18, 36)
    }

    /// Maps 60..=100 image quality to FFmpeg MJPEG `-q:v` (8..=1, lower is better).
    pub fn jpeg_qscale(&self) -> u8 {
        let q = self.image_quality.clamp(60, 100);
        let mapped = 1.0 + ((100 - q) as f64 / 40.0) * 7.0;
        (mapped.round() as u8).clamp(1, 8)
    }

    pub fn audio_bitrate_arg(&self) -> String {
        format!("{}k", self.audio_bitrate_kbps)
    }
}

static SETTINGS_STORE: OnceLock<RwLock<AppSettings>> = OnceLock::new();

fn store() -> &'static RwLock<AppSettings> {
    SETTINGS_STORE.get_or_init(|| RwLock::new(AppSettings::default()))
}

fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Could not resolve app config directory: {e}"))?;
    Ok(dir.join("settings.json"))
}

pub fn init(app: &AppHandle) {
    let loaded = settings_file_path(app)
        .ok()
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|raw| serde_json::from_str::<AppSettings>(&raw).ok())
        .map(AppSettings::sanitize)
        .unwrap_or_default();

    if let Ok(mut guard) = store().write() {
        *guard = loaded;
    }
}

pub fn current_settings() -> AppSettings {
    store()
        .read()
        .map(|guard| guard.clone())
        .unwrap_or_default()
}

pub fn save_settings(app: &AppHandle, next: AppSettings) -> Result<AppSettings, String> {
    let sanitized = next.sanitize();
    let path = settings_file_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create config directory: {e}"))?;
    }

    let json = serde_json::to_string_pretty(&sanitized)
        .map_err(|e| format!("Failed to serialize settings: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write settings file: {e}"))?;

    if let Ok(mut guard) = store().write() {
        *guard = sanitized.clone();
    }

    Ok(sanitized)
}

pub fn reset_settings(app: &AppHandle) -> Result<AppSettings, String> {
    save_settings(app, AppSettings::default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_clamps_values_and_trims_paths() {
        let dirty = AppSettings {
            ffmpeg_path: "  C:\\ffmpeg\\bin\\ffmpeg.exe  ".to_owned(),
            ffprobe_path: "  ".to_owned(),
            default_output_dir: "  C:\\Exports  ".to_owned(),
            video_crf: 50,
            audio_bitrate_kbps: 250,
            image_quality: 10,
            ..AppSettings::default()
        };

        let clean = dirty.sanitize();
        assert_eq!(clean.ffmpeg_path, "C:\\ffmpeg\\bin\\ffmpeg.exe");
        assert_eq!(clean.ffprobe_path, "");
        assert_eq!(clean.default_output_dir, "C:\\Exports");
        assert_eq!(clean.video_crf, 28);
        assert_eq!(clean.audio_bitrate_kbps, 256);
        assert_eq!(clean.image_quality, 60);
    }

    #[test]
    fn maps_jpeg_qscale_and_vp9_crf() {
        let high = AppSettings {
            image_quality: 100,
            video_crf: 16,
            ..AppSettings::default()
        };
        assert_eq!(high.jpeg_qscale(), 1);
        assert_eq!(high.vp9_crf(), 22);

        let low = AppSettings {
            image_quality: 60,
            video_crf: 28,
            ..AppSettings::default()
        };
        assert_eq!(low.jpeg_qscale(), 8);
        assert_eq!(low.vp9_crf(), 34);
    }

    #[test]
    fn deserializes_partial_json_with_defaults() {
        let parsed: AppSettings =
            serde_json::from_str(r#"{"videoCrf": 22, "autoRevealOutput": true}"#).unwrap();
        assert_eq!(parsed.video_crf, 22);
        assert!(parsed.auto_reveal_output);
        assert_eq!(parsed.encoding_preset, EncodingPreset::Fast);
        assert_eq!(parsed.audio_bitrate_kbps, 192);
        assert!(parsed.module_order.is_empty());
        assert!(parsed.hidden_modules.is_empty());
    }

    #[test]
    fn sanitize_dedupes_module_lists() {
        let dirty = AppSettings {
            module_order: vec![
                "  rotate  ".to_owned(),
                "metadata".to_owned(),
                "rotate".to_owned(),
                "".to_owned(),
            ],
            hidden_modules: vec![
                "rotate".to_owned(),
                "  rotate ".to_owned(),
                "unknown".to_owned(),
            ],
            ..AppSettings::default()
        };

        let clean = dirty.sanitize();
        assert_eq!(
            clean.module_order,
            vec!["rotate".to_owned(), "metadata".to_owned()]
        );
        assert_eq!(
            clean.hidden_modules,
            vec!["rotate".to_owned(), "unknown".to_owned()]
        );
    }
}
