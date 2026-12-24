use crate::ffmpeg::{
    ProgressUpdate, TempPathsGuard, container_supports_codecs, encode_base64,
    ensure_ffmpeg_available, ffmpeg_command, ffprobe_command, paths_match, probe_video,
    run_ffmpeg_with_progress, unique_stamp,
};
use crate::settings;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RotationAngle {
    None,
    Cw90,
    Ccw90,
    Deg180,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CropRect {
    pub width: u32,
    pub height: u32,
    pub x: u32,
    pub y: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformAnalysis {
    pub display_width: u32,
    pub display_height: u32,
    pub existing_rotation: i32,
    pub is_vertical: bool,
    pub detected_crop: Option<CropRect>,
    pub has_black_bars: bool,
    pub lossless_supported: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformPreviewRequest {
    pub input_path: String,
    pub rotation: RotationAngle,
    pub flip_horizontal: bool,
    pub flip_vertical: bool,
    pub crop: Option<CropRect>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformVideoRequest {
    pub input_path: String,
    pub output_path: Option<String>,
    pub overwrite: bool,
    pub rotation: RotationAngle,
    pub flip_horizontal: bool,
    pub flip_vertical: bool,
    pub crop: Option<CropRect>,
    pub lossless: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformVideoResult {
    pub output_path: String,
    pub output_size_bytes: u64,
    pub output_width: u32,
    pub output_height: u32,
    pub lossless: bool,
    pub rotated: bool,
    pub flipped: bool,
    pub cropped: bool,
    pub overwritten: bool,
    pub elapsed_ms: u64,
}

struct StreamGeometry {
    coded_width: u32,
    coded_height: u32,
    display_width: u32,
    display_height: u32,
    /// Existing display rotation in degrees CCW (FFmpeg Display Matrix convention)
    existing_rotation_ccw: i32,
    duration_secs: Option<f64>,
    audio_codec: Option<String>,
    has_audio: bool,
}

fn normalize_angle(deg: i32) -> i32 {
    let mut a = deg % 360;
    if a > 180 {
        a -= 360;
    } else if a <= -180 {
        a += 360;
    }
    if a == -180 { 180 } else { a }
}

fn container_supports_display_rotation(ext: &str) -> bool {
    matches!(ext, "mp4" | "m4v" | "mov" | "mkv")
}

fn oriented_dimensions(width: u32, height: u32, rotation: RotationAngle) -> (u32, u32) {
    match rotation {
        RotationAngle::Cw90 | RotationAngle::Ccw90 => (height, width),
        RotationAngle::None | RotationAngle::Deg180 => (width, height),
    }
}

fn validate_crop(crop: CropRect, frame_width: u32, frame_height: u32) -> Result<CropRect, String> {
    if crop.width < 16 || crop.height < 16 {
        return Err(crate::i18n::err("errors.transform.invalidCrop"));
    }
    let Some(x2) = crop.x.checked_add(crop.width) else {
        return Err(crate::i18n::err("errors.transform.invalidCrop"));
    };
    let Some(y2) = crop.y.checked_add(crop.height) else {
        return Err(crate::i18n::err("errors.transform.invalidCrop"));
    };
    if x2 > frame_width || y2 > frame_height {
        return Err(crate::i18n::err("errors.transform.invalidCrop"));
    }
    Ok(crop)
}

fn probe_stream_geometry(path_str: &str) -> Result<StreamGeometry, String> {
    let out = ffprobe_command()
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            path_str,
        ])
        .output()
        .map_err(|e| format!("Failed to execute ffprobe: {e}"))?;

    if !out.status.success() {
        return Err(crate::i18n::err("errors.transform.ffprobeGeometry"));
    }

    let json: Value = serde_json::from_slice(&out.stdout)
        .map_err(|e| format!("Failed to parse ffprobe output: {e}"))?;

    let duration_secs = json
        .pointer("/format/duration")
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<f64>().ok());

    let streams = json
        .get("streams")
        .and_then(Value::as_array)
        .ok_or_else(|| crate::i18n::err("errors.transform.noStreams"))?;

    let mut video_stream: Option<&Value> = None;
    let mut audio_codec: Option<String> = None;
    let mut has_audio = false;

    for stream in streams {
        let kind = stream.get("codec_type").and_then(Value::as_str);
        match kind {
            Some("video") if video_stream.is_none() => {
                let is_attached_pic = stream
                    .pointer("/disposition/attached_pic")
                    .and_then(Value::as_i64)
                    .unwrap_or(0)
                    != 0;
                if !is_attached_pic {
                    video_stream = Some(stream);
                }
            }
            Some("audio") if !has_audio => {
                has_audio = true;
                audio_codec = stream
                    .get("codec_name")
                    .and_then(Value::as_str)
                    .map(str::to_lowercase);
            }
            _ => {}
        }
    }

    let vstream =
        video_stream.ok_or_else(|| crate::i18n::err("errors.transform.noVideoStream"))?;

    let coded_width = vstream
        .get("width")
        .and_then(Value::as_u64)
        .and_then(|v| u32::try_from(v).ok())
        .ok_or_else(|| crate::i18n::err("errors.transform.noWidth"))?;
    let coded_height = vstream
        .get("height")
        .and_then(Value::as_u64)
        .and_then(|v| u32::try_from(v).ok())
        .ok_or_else(|| crate::i18n::err("errors.transform.noHeight"))?;

    // Prefer side_data_list Display Matrix rotation (degrees CCW); fallback to legacy tags.rotate (CW)
    let side_data_rot = vstream
        .get("side_data_list")
        .and_then(Value::as_array)
        .and_then(|list| {
            list.iter().find_map(|entry| {
                entry
                    .get("rotation")
                    .and_then(|r| r.as_f64().or_else(|| r.as_str()?.parse::<f64>().ok()))
                    .map(|r| normalize_angle(r.round() as i32))
            })
        });

    let tag_rot_ccw = vstream
        .pointer("/tags/rotate")
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<f64>().ok())
        .map(|cw| normalize_angle(-(cw.round() as i32)));

    let existing_rotation_ccw = side_data_rot.or(tag_rot_ccw).unwrap_or(0);

    let swapped = existing_rotation_ccw.abs() % 180 == 90;
    let (display_width, display_height) = if swapped {
        (coded_height, coded_width)
    } else {
        (coded_width, coded_height)
    };

    Ok(StreamGeometry {
        coded_width,
        coded_height,
        display_width,
        display_height,
        existing_rotation_ccw,
        duration_secs,
        audio_codec,
        has_audio,
    })
}

fn parse_cropdetect_line(line: &str) -> Option<CropRect> {
    let idx = line.rfind("crop=")?;
    let token = line[idx + 5..].split_whitespace().next()?;
    let mut parts = token.split(':');
    let w: i32 = parts.next()?.parse().ok()?;
    let h: i32 = parts.next()?.parse().ok()?;
    let x: i32 = parts.next()?.parse().ok()?;
    let y: i32 = parts.next()?.parse().ok()?;
    if w < 16 || h < 16 || x < 0 || y < 0 {
        return None;
    }
    Some(CropRect {
        width: w as u32,
        height: h as u32,
        x: x as u32,
        y: y as u32,
    })
}

fn compute_crop_union(
    samples: &[CropRect],
    frame_width: u32,
    frame_height: u32,
) -> Option<CropRect> {
    if samples.is_empty() || frame_width < 64 || frame_height < 64 {
        return None;
    }

    let mut min_x = u32::MAX;
    let mut min_y = u32::MAX;
    let mut max_x2 = 0_u32;
    let mut max_y2 = 0_u32;

    for s in samples {
        let x = s.x.min(frame_width);
        let y = s.y.min(frame_height);
        let x2 = s.x.saturating_add(s.width).min(frame_width);
        let y2 = s.y.saturating_add(s.height).min(frame_height);
        if x2 <= x || y2 <= y {
            continue;
        }
        min_x = min_x.min(x);
        min_y = min_y.min(y);
        max_x2 = max_x2.max(x2);
        max_y2 = max_y2.max(y2);
    }

    if min_x == u32::MAX || min_y == u32::MAX {
        return None;
    }

    let width = max_x2.saturating_sub(min_x) & !1;
    let height = max_y2.saturating_sub(min_y) & !1;
    if width < 64 || height < 64 {
        return None;
    }

    let cropped_x = frame_width.saturating_sub(width);
    let cropped_y = frame_height.saturating_sub(height);
    let min_x_bar = (frame_width / 25).max(16);
    let min_y_bar = (frame_height / 25).max(16);

    if cropped_x >= min_x_bar || cropped_y >= min_y_bar {
        Some(CropRect {
            width,
            height,
            x: min_x,
            y: min_y,
        })
    } else {
        None
    }
}

fn detect_black_bars(
    input_path: &str,
    display_width: u32,
    display_height: u32,
    duration_secs: Option<f64>,
) -> Option<CropRect> {
    let timestamps: Vec<f64> = match duration_secs {
        Some(d) if d.is_finite() && d > 4.0 => vec![d * 0.15, d * 0.35, d * 0.55, d * 0.75],
        Some(d) if d.is_finite() && d > 1.0 => vec![d * 0.25, d * 0.65],
        _ => vec![0.0],
    };

    let mut samples = Vec::new();
    for ts in timestamps {
        let out = ffmpeg_command()
            .args([
                "-hide_banner",
                "-ss",
                &format!("{ts:.3}"),
                "-i",
                input_path,
                "-frames:v",
                "3",
                "-vf",
                "cropdetect=limit=24:round=2:reset=0",
                "-f",
                "null",
                "-",
            ])
            .output();

        if let Ok(output) = out {
            let stderr = String::from_utf8_lossy(&output.stderr);
            for line in stderr.lines() {
                if let Some(rect) = parse_cropdetect_line(line) {
                    samples.push(rect);
                }
            }
        }
    }

    compute_crop_union(&samples, display_width, display_height)
}

pub fn analyze_transform(input_path: &str) -> Result<TransformAnalysis, String> {
    ensure_ffmpeg_available()?;
    let path = Path::new(input_path);
    if !path.is_file() {
        return Err(crate::i18n::err_with(
            "errors.inputNotFound",
            crate::i18n::params([crate::i18n::param_str("path", input_path)]),
        ));
    }

    let geom = probe_stream_geometry(input_path)?;
    let detected_crop = detect_black_bars(
        input_path,
        geom.display_width,
        geom.display_height,
        geom.duration_secs,
    );

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_default();

    let content_is_vertical = detected_crop.is_some_and(|c| c.height > c.width);
    let is_vertical = geom.display_height > geom.display_width || content_is_vertical;

    Ok(TransformAnalysis {
        display_width: geom.display_width,
        display_height: geom.display_height,
        existing_rotation: geom.existing_rotation_ccw,
        is_vertical,
        has_black_bars: detected_crop.is_some(),
        detected_crop,
        lossless_supported: container_supports_display_rotation(&ext),
    })
}

/// Builds the FFmpeg `-vf` chain in consistent visual order:
/// 1. Rotate
/// 2. Flip (horizontal / vertical)
/// 3. Crop (in post-rotate+flip coordinates)
/// 4. Preview downscale OR even-dimension guard for encoding
fn build_video_filter(
    rotation: RotationAngle,
    flip_horizontal: bool,
    flip_vertical: bool,
    crop: Option<CropRect>,
    max_preview_width: Option<u32>,
) -> String {
    let mut filters: Vec<String> = Vec::new();

    match rotation {
        RotationAngle::None => {}
        RotationAngle::Cw90 => filters.push("transpose=1".to_owned()),
        RotationAngle::Ccw90 => filters.push("transpose=2".to_owned()),
        RotationAngle::Deg180 => {
            filters.push("hflip".to_owned());
            filters.push("vflip".to_owned());
        }
    }

    if flip_horizontal {
        filters.push("hflip".to_owned());
    }
    if flip_vertical {
        filters.push("vflip".to_owned());
    }

    if let Some(c) = crop {
        filters.push(format!("crop={}:{}:{}:{}", c.width, c.height, c.x, c.y));
    }

    if let Some(max_w) = max_preview_width {
        filters.push(format!("scale='min({max_w},iw)':-2:flags=fast_bilinear"));
    } else {
        // Ensure even dimensions without ever adding black padding
        filters.push("crop=trunc(iw/2)*2:trunc(ih/2)*2".to_owned());
    }

    filters.join(",")
}

pub fn preview_transform_frame(req: &TransformPreviewRequest) -> Result<String, String> {
    ensure_ffmpeg_available()?;
    if !Path::new(&req.input_path).is_file() {
        return Err(crate::i18n::err_with(
            "errors.inputNotFound",
            crate::i18n::params([crate::i18n::param_str("path", req.input_path.as_str())]),
        ));
    }

    let info = probe_video(&req.input_path)?;
    let seek_secs = match info.duration_secs {
        Some(d) if d.is_finite() && d > 2.0 => (d * 0.15).min(2.0),
        _ => 0.0,
    };

    let vf = build_video_filter(
        req.rotation,
        req.flip_horizontal,
        req.flip_vertical,
        req.crop,
        Some(720),
    );

    let capture = |ts: f64| -> Option<Vec<u8>> {
        let out = ffmpeg_command()
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-ss",
                &format!("{ts:.3}"),
                "-i",
                &req.input_path,
                "-frames:v",
                "1",
                "-vf",
                &vf,
                "-q:v",
                "4",
                "-f",
                "image2pipe",
                "-vcodec",
                "mjpeg",
                "pipe:1",
            ])
            .output()
            .ok()?;

        if out.status.success() && !out.stdout.is_empty() {
            Some(out.stdout)
        } else {
            None
        }
    };

    let bytes = capture(seek_secs)
        .or_else(|| (seek_secs > 0.0).then(|| capture(0.0)).flatten())
        .ok_or_else(|| crate::i18n::err("errors.transform.previewFailed"))?;

    Ok(format!("data:image/jpeg;base64,{}", encode_base64(&bytes)))
}

fn temp_sibling_path(target: &Path, label: &str) -> PathBuf {
    let parent = target.parent().unwrap_or_else(|| Path::new("."));
    let stem = target
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("video");
    let ext = target
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("mp4");
    parent.join(format!(
        ".{stem}.{label}-{}-{}.{ext}",
        std::process::id(),
        unique_stamp()
    ))
}

fn replace_file_safely(temp_file: &Path, destination: &Path) -> Result<(), String> {
    let backup = temp_sibling_path(destination, "tfm-bak");
    fs::rename(destination, &backup)
        .map_err(|e| crate::i18n::err_error("errors.overwrite.prepare", e))?;

    if let Err(err) = fs::rename(temp_file, destination) {
        let _ = fs::rename(&backup, destination);
        return Err(crate::i18n::err_error("errors.overwrite.replace", err));
    }

    let _ = fs::remove_file(&backup);
    Ok(())
}

pub fn transform_video<F>(
    req: &TransformVideoRequest,
    mut on_progress: F,
) -> Result<TransformVideoResult, String>
where
    F: FnMut(ProgressUpdate),
{
    ensure_ffmpeg_available()?;

    let input_path = Path::new(&req.input_path);
    if !input_path.is_file() {
        return Err(crate::i18n::err_with(
            "errors.inputNotFound",
            crate::i18n::params([crate::i18n::param_str("path", req.input_path.as_str())]),
        ));
    }

    let has_rotation = req.rotation != RotationAngle::None;
    let has_flip = req.flip_horizontal || req.flip_vertical;
    let has_crop = req.crop.is_some();

    if !has_rotation && !has_flip && !has_crop {
        return Err(crate::i18n::err("errors.transform.needAction"));
    }

    let is_overwrite = req.overwrite
        || req
            .output_path
            .as_deref()
            .is_none_or(|out| out.trim().is_empty() || paths_match(&req.input_path, out));

    let final_output_path = if is_overwrite {
        req.input_path.clone()
    } else {
        req.output_path
            .clone()
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| crate::i18n::err("errors.outputPathRequired"))?
    };

    let start = Instant::now();
    on_progress(ProgressUpdate::new(
        Some(0.0),
        "progress.transform.inspecting",
    ));

    let geom = probe_stream_geometry(&req.input_path)?;

    let out_ext = Path::new(&final_output_path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_else(|| "mp4".to_owned());

    let (oriented_w, oriented_h) =
        oriented_dimensions(geom.display_width, geom.display_height, req.rotation);

    let validated_crop = match req.crop {
        Some(c) => Some(validate_crop(c, oriented_w, oriented_h)?),
        None => None,
    };

    let use_lossless = req.lossless
        && has_rotation
        && !has_flip
        && validated_crop.is_none()
        && container_supports_display_rotation(&out_ext);

    let (raw_out_w, raw_out_h) = match validated_crop {
        Some(c) => (c.width, c.height),
        None => (oriented_w, oriented_h),
    };
    let (output_width, output_height) = if use_lossless {
        (raw_out_w, raw_out_h)
    } else {
        (raw_out_w & !1, raw_out_h & !1)
    };

    let mut guard = TempPathsGuard(Vec::new());
    let ffmpeg_target_path = if is_overwrite {
        let tmp = temp_sibling_path(Path::new(&final_output_path), "tfm-tmp");
        guard.0.push(tmp.clone());
        tmp
    } else {
        PathBuf::from(&final_output_path)
    };

    let mut cmd = ffmpeg_command();
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-progress",
        "pipe:1",
        "-nostats",
    ]);

    if use_lossless {
        let delta_ccw = match req.rotation {
            RotationAngle::None => 0,
            RotationAngle::Cw90 => -90,
            RotationAngle::Ccw90 => 90,
            RotationAngle::Deg180 => 180,
        };
        let new_ccw = normalize_angle(geom.existing_rotation_ccw + delta_ccw);
        cmd.args([
            "-display_rotation:v:0",
            &new_ccw.to_string(),
            "-i",
            &req.input_path,
            "-map",
            "0",
            "-c",
            "copy",
        ]);
    } else {
        let vf = build_video_filter(
            req.rotation,
            req.flip_horizontal,
            req.flip_vertical,
            validated_crop,
            None,
        );
        cmd.args([
            "-i",
            &req.input_path,
            "-map",
            "0:v:0",
            "-map",
            "0:a?",
            "-vf",
            &vf,
        ]);

        let app_settings = settings::current_settings();
        let audio_bitrate = app_settings.audio_bitrate_arg();

        if out_ext == "webm" {
            let vp9_crf = app_settings.vp9_crf().to_string();
            cmd.args([
                "-c:v",
                "libvpx-vp9",
                "-crf",
                &vp9_crf,
                "-b:v",
                "0",
                "-row-mt",
                "1",
                "-pix_fmt",
                "yuv420p",
            ]);
            if geom.has_audio {
                if container_supports_codecs("webm", None, geom.audio_codec.as_deref()) {
                    cmd.args(["-c:a", "copy"]);
                } else {
                    cmd.args(["-c:a", "libopus", "-b:a", &audio_bitrate]);
                }
            }
        } else {
            let crf = app_settings.video_crf.to_string();
            let preset = app_settings.encoding_preset.as_ffmpeg_str();
            cmd.args([
                "-c:v",
                "libx264",
                "-preset",
                preset,
                "-crf",
                &crf,
                "-pix_fmt",
                "yuv420p",
            ]);
            if geom.has_audio {
                if container_supports_codecs(&out_ext, None, geom.audio_codec.as_deref()) {
                    cmd.args(["-c:a", "copy"]);
                } else {
                    cmd.args(["-c:a", "aac", "-b:a", &audio_bitrate]);
                }
            }
        }
    }

    if matches!(out_ext.as_str(), "mp4" | "m4v" | "mov") {
        cmd.args(["-movflags", "+faststart"]);
    }

    cmd.arg(&ffmpeg_target_path);

    let status_code = if use_lossless {
        "progress.transform.lossless"
    } else {
        "progress.transform.applying"
    };

    on_progress(ProgressUpdate::new(Some(5.0), status_code));

    run_ffmpeg_with_progress(
        &mut cmd,
        geom.duration_secs,
        &crate::i18n::err("errors.ffmpeg.transform"),
        |percent, speed| {
            on_progress(ProgressUpdate::new(percent, status_code).with_speed(speed));
        },
    )?;

    if is_overwrite {
        on_progress(ProgressUpdate::new(
            Some(99.0),
            "progress.common.replacingOriginal",
        ));
        replace_file_safely(&ffmpeg_target_path, Path::new(&final_output_path))?;
        guard.0.retain(|p| p != &ffmpeg_target_path);
    }

    let output_size_bytes = fs::metadata(&final_output_path)
        .map(|m| m.len())
        .map_err(|e| crate::i18n::err_error("errors.outputMissing", e))?;

    let _ = (geom.coded_width, geom.coded_height);

    Ok(TransformVideoResult {
        output_path: final_output_path,
        output_size_bytes,
        output_width,
        output_height,
        lossless: use_lossless,
        rotated: has_rotation,
        flipped: has_flip,
        cropped: validated_crop.is_some(),
        overwritten: is_overwrite,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_cropdetect_output_line() {
        let line = "[Parsed_cropdetect_0 @ 0x1] x1:656 x2:1263 y1:0 y2:1079 w:608 h:1080 x:656 y:0 pts:100 t:0.100 crop=608:1080:656:0";
        assert_eq!(
            parse_cropdetect_line(line),
            Some(CropRect {
                width: 608,
                height: 1080,
                x: 656,
                y: 0,
            })
        );
    }

    #[test]
    fn computes_union_and_detects_pillarbox_bars() {
        let samples = vec![
            CropRect {
                width: 604,
                height: 1080,
                x: 658,
                y: 0,
            },
            CropRect {
                width: 608,
                height: 1080,
                x: 656,
                y: 0,
            },
        ];
        let crop = compute_crop_union(&samples, 1920, 1080);
        assert_eq!(
            crop,
            Some(CropRect {
                width: 608,
                height: 1080,
                x: 656,
                y: 0,
            })
        );
    }

    #[test]
    fn ignores_tiny_crop_without_real_black_bars() {
        let samples = vec![CropRect {
            width: 1916,
            height: 1080,
            x: 2,
            y: 0,
        }];
        assert_eq!(compute_crop_union(&samples, 1920, 1080), None);
    }

    #[test]
    fn normalizes_rotation_angles() {
        assert_eq!(normalize_angle(0), 0);
        assert_eq!(normalize_angle(-90 + -90), 180);
        assert_eq!(normalize_angle(90 + 90), 180);
        assert_eq!(normalize_angle(180 + 90), -90);
        assert_eq!(normalize_angle(-90 + 90), 0);
    }

    #[test]
    fn builds_rotate_flip_crop_filter_chain_in_order() {
        let crop = Some(CropRect {
            width: 1080,
            height: 1080,
            x: 0,
            y: 420,
        });
        assert_eq!(
            build_video_filter(RotationAngle::Cw90, true, false, crop, None),
            "transpose=1,hflip,crop=1080:1080:0:420,crop=trunc(iw/2)*2:trunc(ih/2)*2"
        );
    }

    #[test]
    fn builds_flip_only_filter_chain() {
        assert_eq!(
            build_video_filter(RotationAngle::None, true, true, None, None),
            "hflip,vflip,crop=trunc(iw/2)*2:trunc(ih/2)*2"
        );
    }

    #[test]
    fn validates_crop_bounds() {
        assert!(validate_crop(
            CropRect {
                width: 100,
                height: 100,
                x: 10,
                y: 10
            },
            200,
            200
        )
        .is_ok());

        assert!(validate_crop(
            CropRect {
                width: 100,
                height: 100,
                x: 150,
                y: 10
            },
            200,
            200
        )
        .is_err());

        assert!(validate_crop(
            CropRect {
                width: 8,
                height: 100,
                x: 0,
                y: 0
            },
            200,
            200
        )
        .is_err());
    }
}
