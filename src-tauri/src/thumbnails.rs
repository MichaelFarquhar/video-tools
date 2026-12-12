use crate::ffmpeg::{
    ProgressUpdate, TempPathsGuard, capture_frame_jpeg, encode_base64, ensure_ffmpeg_available,
    ffmpeg_command, ffprobe_command, paths_match, run_ffmpeg_with_progress, unique_stamp,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThumbnailAnalysis {
    pub has_mark_of_the_web: bool,
    pub has_cover_art: bool,
    pub will_apply_faststart: bool,
    pub explorer_soft_warning: bool,
    pub poster_data_url: Option<String>,
    pub poster_timestamp_secs: f64,
    pub extension: String,
    pub duration_secs: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FixThumbnailsRequest {
    pub input_path: String,
    pub output_path: Option<String>,
    pub overwrite: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FixThumbnailsResult {
    pub output_path: String,
    pub output_size_bytes: u64,
    pub overwritten: bool,
    pub stripped_mark_of_the_web: bool,
    pub applied_faststart: bool,
    pub replaced_cover_art: bool,
    pub elapsed_ms: u64,
}

struct ProbeSummary {
    extension: String,
    duration_secs: Option<f64>,
    stream_indices: Vec<usize>,
    has_cover_art: bool,
}

fn poster_seek_secs(duration_secs: Option<f64>) -> f64 {
    match duration_secs {
        Some(d) if d > 2.0 => 1.0_f64.min(d * 0.1),
        _ => 0.0,
    }
}

fn supports_faststart(ext: &str) -> bool {
    matches!(ext, "mp4" | "m4v" | "mov")
}

fn explorer_soft_warning(ext: &str) -> bool {
    matches!(
        ext,
        "mkv" | "webm" | "avi" | "flv" | "wmv" | "ts" | "m2ts" | "mpeg" | "mpg"
    )
}

fn has_mark_of_the_web(path_str: &str) -> bool {
    #[cfg(windows)]
    {
        let ads = format!("{path_str}:Zone.Identifier");
        fs::metadata(&ads).is_ok_and(|m| m.is_file())
    }
    #[cfg(not(windows))]
    {
        let _ = path_str;
        false
    }
}

fn strip_mark_of_the_web(path_str: &str) -> bool {
    #[cfg(windows)]
    {
        let ads = format!("{path_str}:Zone.Identifier");
        if fs::metadata(&ads).is_ok_and(|m| m.is_file()) {
            return fs::remove_file(&ads).is_ok();
        }
        false
    }
    #[cfg(not(windows))]
    {
        let _ = path_str;
        false
    }
}

fn probe_summary(path_str: &str) -> Result<ProbeSummary, String> {
    let path = Path::new(path_str);
    if !path.is_file() {
        return Err(crate::i18n::err_with(
            "errors.inputNotFound",
            crate::i18n::params([crate::i18n::param_str("path", path_str)]),
        ));
    }

    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_default();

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
        return Err(crate::i18n::err("errors.thumbnails.ffprobeFailed"));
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
        .ok_or_else(|| crate::i18n::err("errors.thumbnails.noStreams"))?;

    let mut stream_indices: Vec<usize> = Vec::new();
    let mut has_cover_art = false;
    let mut has_video = false;

    for stream in streams {
        let index = stream
            .get("index")
            .and_then(Value::as_u64)
            .and_then(|v| usize::try_from(v).ok())
            .ok_or_else(|| crate::i18n::err("errors.thumbnails.noStreams"))?;

        let is_attached_pic = stream
            .pointer("/disposition/attached_pic")
            .and_then(Value::as_i64)
            .unwrap_or(0)
            != 0;

        if is_attached_pic {
            has_cover_art = true;
            continue;
        }

        if stream.get("codec_type").and_then(Value::as_str) == Some("video") {
            has_video = true;
        }

        stream_indices.push(index);
    }

    if !has_video {
        return Err(crate::i18n::err("errors.thumbnails.noVideoStream"));
    }

    Ok(ProbeSummary {
        extension,
        duration_secs,
        stream_indices,
        has_cover_art,
    })
}

fn poster_data_url(path_str: &str, seek_secs: f64) -> Option<String> {
    let bytes = capture_frame_jpeg(path_str, seek_secs, 480, 4).or_else(|| {
        (seek_secs > 0.0)
            .then(|| capture_frame_jpeg(path_str, 0.0, 480, 4))
            .flatten()
    })?;
    Some(format!("data:image/jpeg;base64,{}", encode_base64(&bytes)))
}

fn extract_poster_file(
    path_str: &str,
    seek_secs: f64,
    dest: &Path,
) -> Result<f64, String> {
    let try_seek = |secs: f64| -> bool {
        capture_frame_jpeg(path_str, secs, 1280, 2)
            .filter(|bytes| !bytes.is_empty())
            .and_then(|bytes| fs::write(dest, bytes).ok().map(|_| ()))
            .is_some()
    };

    if try_seek(seek_secs) {
        return Ok(seek_secs);
    }
    if seek_secs > 0.0 && try_seek(0.0) {
        return Ok(0.0);
    }
    Err(crate::i18n::err("errors.thumbnails.posterFailed"))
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
    let backup = temp_sibling_path(destination, "thumb-bak");
    fs::rename(destination, &backup)
        .map_err(|e| crate::i18n::err_error("errors.overwrite.prepare", e))?;

    if let Err(err) = fs::rename(temp_file, destination) {
        let _ = fs::rename(&backup, destination);
        return Err(crate::i18n::err_error("errors.overwrite.replace", err));
    }

    let _ = fs::remove_file(&backup);
    Ok(())
}

pub fn analyze_thumbnails(input_path: &str) -> Result<ThumbnailAnalysis, String> {
    ensure_ffmpeg_available()?;
    let summary = probe_summary(input_path)?;
    let seek = poster_seek_secs(summary.duration_secs);

    Ok(ThumbnailAnalysis {
        has_mark_of_the_web: has_mark_of_the_web(input_path),
        has_cover_art: summary.has_cover_art,
        will_apply_faststart: supports_faststart(&summary.extension),
        explorer_soft_warning: explorer_soft_warning(&summary.extension),
        poster_data_url: poster_data_url(input_path, seek),
        poster_timestamp_secs: seek,
        extension: summary.extension,
        duration_secs: summary.duration_secs,
    })
}

pub fn fix_thumbnails<F>(
    req: &FixThumbnailsRequest,
    mut on_progress: F,
) -> Result<FixThumbnailsResult, String>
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

    // Keep the same container/extension as the source.
    let out_ext = Path::new(&final_output_path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_default();
    let in_ext = input_path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_default();
    if !out_ext.is_empty() && !in_ext.is_empty() && out_ext != in_ext {
        return Err(crate::i18n::err_with(
            "errors.thumbnails.containerMismatch",
            crate::i18n::params([
                crate::i18n::param_str("input", in_ext.as_str()),
                crate::i18n::param_str("output", out_ext.as_str()),
            ]),
        ));
    }

    let start = Instant::now();
    on_progress(ProgressUpdate::new(
        Some(0.0),
        "progress.thumbnails.inspecting",
    ));

    let summary = probe_summary(&req.input_path)?;
    let applied_faststart = supports_faststart(&summary.extension);
    let replaced_cover_art = summary.has_cover_art;

    let stripped_mark_of_the_web = strip_mark_of_the_web(&req.input_path);
    if stripped_mark_of_the_web {
        on_progress(ProgressUpdate::new(
            Some(4.0),
            "progress.thumbnails.strippingMotw",
        ));
    }

    let mut temp_files: Vec<PathBuf> = Vec::new();
    let poster_path = {
        let tmp = std::env::temp_dir().join(format!(
            "video-tools-poster-{}-{}.jpg",
            std::process::id(),
            unique_stamp()
        ));
        temp_files.push(tmp.clone());
        tmp
    };

    on_progress(ProgressUpdate::new(
        Some(8.0),
        "progress.thumbnails.extractingPoster",
    ));
    let seek = poster_seek_secs(summary.duration_secs);
    extract_poster_file(&req.input_path, seek, &poster_path)?;

    let ffmpeg_target_path = if is_overwrite {
        let tmp = temp_sibling_path(Path::new(&final_output_path), "thumb-tmp");
        temp_files.push(tmp.clone());
        tmp
    } else {
        PathBuf::from(&final_output_path)
    };

    let mut guard = TempPathsGuard(temp_files);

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
        "-i",
    ]);
    cmd.arg(&poster_path);

    // Map every non-cover stream, then the new poster.
    for index in &summary.stream_indices {
        cmd.args(["-map", &format!("0:{index}")]);
    }
    cmd.args(["-map", "1:v:0"]);

    let cover_out_idx = summary.stream_indices.len();

    // Lossless for existing streams; poster stays JPEG/MJPEG.
    cmd.args(["-c", "copy"]);
    cmd.args([&format!("-c:{cover_out_idx}"), "mjpeg"]);
    cmd.args([&format!("-disposition:{cover_out_idx}"), "attached_pic"]);

    // Preserve container metadata and chapters.
    cmd.args(["-map_metadata", "0"]);
    cmd.args(["-map_chapters", "0"]);

    if applied_faststart {
        cmd.args(["-movflags", "+faststart"]);
    }

    cmd.arg(&ffmpeg_target_path);

    let status_code = "progress.thumbnails.remuxing";
    on_progress(ProgressUpdate::new(Some(12.0), status_code));

    run_ffmpeg_with_progress(
        &mut cmd,
        summary.duration_secs,
        &crate::i18n::err("errors.ffmpeg.fixThumbnails"),
        |percent, speed| {
            // Remux spans ~12%..98% of the overall bar.
            let scaled = percent.map(|p| 12.0 + p * 0.86);
            on_progress(ProgressUpdate::new(scaled, status_code).with_speed(speed));
        },
    )?;

    if is_overwrite {
        on_progress(ProgressUpdate::new(
            Some(99.0),
            "progress.common.replacingOriginal",
        ));
        replace_file_safely(&ffmpeg_target_path, Path::new(&final_output_path))?;
        guard.0.retain(|p| p != &ffmpeg_target_path);
        // MOTW can reappear on the replaced file in some edge cases; strip again.
        let _ = strip_mark_of_the_web(&final_output_path);
    }

    let output_size_bytes = fs::metadata(&final_output_path)
        .map(|m| m.len())
        .map_err(|e| crate::i18n::err_error("errors.outputMissing", e))?;

    Ok(FixThumbnailsResult {
        output_path: final_output_path,
        output_size_bytes,
        overwritten: is_overwrite,
        stripped_mark_of_the_web,
        applied_faststart,
        replaced_cover_art,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}
