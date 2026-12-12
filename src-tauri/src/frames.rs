use crate::ffmpeg::{
    ProgressUpdate, capture_frame_jpeg, encode_base64, ensure_ffmpeg_available, ffmpeg_command,
    probe_video, run_ffmpeg, run_ffmpeg_with_progress,
};
use crate::settings;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FrameExtractMode {
    Single,
    Interval,
    ContactSheet,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImageFormat {
    Png,
    Jpg,
    Webp,
}

impl ImageFormat {
    pub fn extension(self) -> &'static str {
        match self {
            ImageFormat::Png => "png",
            ImageFormat::Jpg => "jpg",
            ImageFormat::Webp => "webp",
        }
    }

    fn apply_quality_args(self, cmd: &mut Command) {
        let app_settings = settings::current_settings();
        match self {
            ImageFormat::Png => {}
            ImageFormat::Jpg => {
                let q = app_settings.jpeg_qscale().to_string();
                cmd.args(["-q:v", &q]);
            }
            ImageFormat::Webp => {
                let q = app_settings.image_quality.to_string();
                cmd.args(["-quality", &q]);
            }
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameExtractRequest {
    pub input_path: String,
    pub mode: FrameExtractMode,
    pub output_path: String,
    pub format: ImageFormat,
    pub timestamp_secs: Option<f64>,
    pub interval_secs: Option<f64>,
    pub columns: Option<u32>,
    pub rows: Option<u32>,
    pub max_width: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameExtractResult {
    pub output_path: String,
    pub reveal_path: String,
    pub frame_count: usize,
    pub total_size_bytes: u64,
    pub elapsed_ms: u64,
    pub mode: FrameExtractMode,
}

pub fn preview_frame(input_path: &str, timestamp_secs: f64) -> Result<String, String> {
    ensure_ffmpeg_available()?;
    let bytes = capture_frame_jpeg(input_path, timestamp_secs, 720, 4)
        .ok_or_else(|| crate::i18n::err("errors.frames.previewFailed"))?;
    Ok(format!("data:image/jpeg;base64,{}", encode_base64(&bytes)))
}

pub fn extract_frames<F>(
    req: &FrameExtractRequest,
    mut on_progress: F,
) -> Result<FrameExtractResult, String>
where
    F: FnMut(ProgressUpdate),
{
    ensure_ffmpeg_available()?;

    let input = Path::new(&req.input_path);
    if !input.is_file() {
        return Err(crate::i18n::err_with(
            "errors.inputMissing",
            crate::i18n::params([crate::i18n::param_str("path", req.input_path.as_str())]),
        ));
    }

    let start = Instant::now();
    match req.mode {
        FrameExtractMode::Single => extract_single_frame(req, start, &mut on_progress),
        FrameExtractMode::Interval => extract_interval_frames(req, start, &mut on_progress),
        FrameExtractMode::ContactSheet => extract_contact_sheet(req, start, &mut on_progress),
    }
}

fn extract_single_frame(
    req: &FrameExtractRequest,
    start: Instant,
    on_progress: &mut dyn FnMut(ProgressUpdate),
) -> Result<FrameExtractResult, String> {
    on_progress(ProgressUpdate::new(None, "progress.frames.extracting"));

    let ts = req.timestamp_secs.unwrap_or(0.0).max(0.0);
    let mut cmd = ffmpeg_command();
    cmd.args(["-hide_banner", "-loglevel", "error", "-y"])
        .args(["-ss", &format!("{ts:.3}"), "-i", &req.input_path])
        .args(["-frames:v", "1"]);

    if let Some(w) = req.max_width.filter(|&w| w >= 64) {
        cmd.args(["-vf", &format!("scale='min({w},iw)':-2:flags=lanczos")]);
    }
    req.format.apply_quality_args(&mut cmd);
    cmd.arg(&req.output_path);

    run_ffmpeg(&mut cmd, &crate::i18n::err("errors.ffmpeg.extractFrame"))?;

    on_progress(ProgressUpdate::new(Some(100.0), "progress.frames.extracted"));

    let size = fs::metadata(&req.output_path)
        .map(|m| m.len())
        .map_err(|e| crate::i18n::err_error("errors.frames.outputMissing", e))?;

    Ok(FrameExtractResult {
        output_path: req.output_path.clone(),
        reveal_path: req.output_path.clone(),
        frame_count: 1,
        total_size_bytes: size,
        elapsed_ms: start.elapsed().as_millis() as u64,
        mode: FrameExtractMode::Single,
    })
}

fn extract_interval_frames(
    req: &FrameExtractRequest,
    start: Instant,
    on_progress: &mut dyn FnMut(ProgressUpdate),
) -> Result<FrameExtractResult, String> {
    let interval = req.interval_secs.unwrap_or(5.0);
    if !interval.is_finite() || interval <= 0.0 {
        return Err(crate::i18n::err("errors.frames.intervalInvalid"));
    }

    let out_dir = Path::new(&req.output_path);
    fs::create_dir_all(out_dir).map_err(|e| {
        crate::i18n::err_with(
            "errors.frames.createFolder",
            crate::i18n::params([
                crate::i18n::param_str("path", req.output_path.as_str()),
                crate::i18n::param_str("error", e.to_string()),
            ]),
        )
    })?;

    let info = probe_video(&req.input_path).ok();
    let duration = info.and_then(|i| i.duration_secs);

    let stem = sanitize_stem(
        Path::new(&req.input_path)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("frame"),
    );
    let ext = req.format.extension();
    let prefix = format!("{stem}_frame_");
    let pattern_path = out_dir.join(format!("{prefix}%04d.{ext}"));

    let filter = build_interval_filter(interval, req.max_width);
    on_progress(ProgressUpdate::new(Some(0.0), "progress.frames.extractingInterval"));

    let mut cmd = ffmpeg_command();
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-progress",
        "pipe:1",
        "-nostats",
        "-i",
        &req.input_path,
    ])
    .args(["-vf", &filter]);
    req.format.apply_quality_args(&mut cmd);
    cmd.arg(&pattern_path);

    run_ffmpeg_with_progress(
        &mut cmd,
        duration,
        &crate::i18n::err("errors.ffmpeg.extractInterval"),
        |percent, speed| {
            on_progress(
                ProgressUpdate::new(percent, "progress.frames.extractingInterval")
                    .with_speed(speed),
            );
        },
    )?;

    let mut created: Vec<(PathBuf, u64)> = Vec::new();
    let entries = fs::read_dir(out_dir)
        .map_err(|e| format!("Failed to read output directory: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if let Some(name) = path.file_name().and_then(|n| n.to_str())
            && name.starts_with(&prefix)
            && name.ends_with(&format!(".{ext}"))
        {
            let bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
            created.push((path, bytes));
        }
    }
    created.sort_by(|a, b| a.0.cmp(&b.0));

    if created.is_empty() {
        return Err(crate::i18n::err("errors.frames.noneExtracted"));
    }

    let total_size_bytes: u64 = created.iter().map(|(_, b)| *b).sum();
    let reveal_path = created[0].0.to_string_lossy().into_owned();

    Ok(FrameExtractResult {
        output_path: req.output_path.clone(),
        reveal_path,
        frame_count: created.len(),
        total_size_bytes,
        elapsed_ms: start.elapsed().as_millis() as u64,
        mode: FrameExtractMode::Interval,
    })
}

fn extract_contact_sheet(
    req: &FrameExtractRequest,
    start: Instant,
    on_progress: &mut dyn FnMut(ProgressUpdate),
) -> Result<FrameExtractResult, String> {
    let cols = req.columns.unwrap_or(4);
    let rows = req.rows.unwrap_or(4);
    let tile_width = req.max_width.unwrap_or(320);

    let status_params = crate::i18n::params([
        crate::i18n::param_u64("cols", u64::from(cols)),
        crate::i18n::param_u64("rows", u64::from(rows)),
    ]);
    on_progress(ProgressUpdate::with_params(
        Some(0.0),
        "progress.frames.generatingSheet",
        status_params.clone(),
    ));

    let info = probe_video(&req.input_path)?;
    let duration = info
        .duration_secs
        .filter(|&d| d > 0.0)
        .ok_or_else(|| crate::i18n::err("errors.frames.noDurationSheet"))?;

    let filter = build_contact_sheet_filter(duration, cols, rows, tile_width)?;

    let mut cmd = ffmpeg_command();
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-progress",
        "pipe:1",
        "-nostats",
        "-i",
        &req.input_path,
    ])
    .args(["-vf", &filter])
    .args(["-frames:v", "1"]);
    req.format.apply_quality_args(&mut cmd);
    cmd.arg(&req.output_path);

    run_ffmpeg_with_progress(
        &mut cmd,
        Some(duration),
        &crate::i18n::err("errors.ffmpeg.contactSheet"),
        |percent, speed| {
            on_progress(
                ProgressUpdate::with_params(
                    percent,
                    "progress.frames.generatingSheet",
                    status_params.clone(),
                )
                .with_speed(speed),
            );
        },
    )?;

    let size = fs::metadata(&req.output_path)
        .map(|m| m.len())
        .map_err(|e| crate::i18n::err_error("errors.frames.sheetMissing", e))?;

    Ok(FrameExtractResult {
        output_path: req.output_path.clone(),
        reveal_path: req.output_path.clone(),
        frame_count: (cols * rows) as usize,
        total_size_bytes: size,
        elapsed_ms: start.elapsed().as_millis() as u64,
        mode: FrameExtractMode::ContactSheet,
    })
}

fn sanitize_stem(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "video".to_owned()
    } else {
        cleaned
    }
}

fn build_interval_filter(interval_secs: f64, max_width: Option<u32>) -> String {
    let fps_expr = format!("fps=1/{interval_secs:.3}");
    match max_width.filter(|&w| w >= 64) {
        Some(w) => format!("{fps_expr},scale='min({w},iw)':-2:flags=lanczos"),
        None => fps_expr,
    }
}

fn build_contact_sheet_filter(
    duration_secs: f64,
    cols: u32,
    rows: u32,
    tile_width: u32,
) -> Result<String, String> {
    if !(1..=10).contains(&cols) || !(1..=10).contains(&rows) {
        return Err(crate::i18n::err("errors.frames.gridBounds"));
    }
    if !(80..=1920).contains(&tile_width) {
        return Err(crate::i18n::err("errors.frames.tileWidthBounds"));
    }
    let total_tiles = cols * rows;
    let fps = (total_tiles as f64) / duration_secs;
    Ok(format!(
        "fps={fps:.6},scale={tile_width}:-2:flags=lanczos,tile={cols}x{rows}:padding=4:margin=8:color=0x171a21"
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interval_filter_with_and_without_width() {
        assert_eq!(build_interval_filter(5.0, None), "fps=1/5.000");
        assert_eq!(
            build_interval_filter(2.5, Some(1280)),
            "fps=1/2.500,scale='min(1280,iw)':-2:flags=lanczos"
        );
    }

    #[test]
    fn contact_sheet_filter_computes_fps_and_tile() {
        let filter = build_contact_sheet_filter(80.0, 4, 4, 320).unwrap();
        assert!(filter.starts_with("fps=0.200000,scale=320:-2:flags=lanczos,tile=4x4:"));
    }

    #[test]
    fn contact_sheet_rejects_invalid_grid() {
        assert!(build_contact_sheet_filter(60.0, 0, 4, 320).is_err());
        assert!(build_contact_sheet_filter(60.0, 12, 4, 320).is_err());
        assert!(build_contact_sheet_filter(60.0, 4, 4, 40).is_err());
    }
}
