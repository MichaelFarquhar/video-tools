use crate::ffmpeg::{
    ProgressUpdate, ensure_ffmpeg_available, ffmpeg_command, probe_video,
    run_ffmpeg_with_progress,
};
use crate::settings;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::process::Command;
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImageFormat {
    Png,
    Jpg,
    Webp,
}

impl ImageFormat {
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
    pub output_path: String,
    pub format: ImageFormat,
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
    extract_contact_sheet(req, start, &mut on_progress)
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
    })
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
