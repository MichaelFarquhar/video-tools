use crate::ffmpeg::{
    ProgressUpdate, TempPathsGuard, encode_base64, ensure_ffmpeg_available, ffmpeg_command,
    ffprobe_command, paths_match, run_ffmpeg_with_progress, unique_stamp,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

const EDITABLE_DISPOSITIONS: &[&str] = &[
    "default",
    "dub",
    "original",
    "comment",
    "lyrics",
    "karaoke",
    "forced",
    "hearing_impaired",
    "visual_impaired",
    "clean_effects",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MetadataEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamMetadata {
    pub index: usize,
    pub codec_type: String,
    pub codec_name: Option<String>,
    pub summary: String,
    pub is_attached_pic: bool,
    pub tags: Vec<MetadataEntry>,
    pub dispositions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterMetadata {
    pub id: i64,
    pub start_secs: f64,
    pub end_secs: f64,
    pub title: String,
    pub tags: Vec<MetadataEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverArtInfo {
    pub stream_index: usize,
    pub codec_name: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoMetadata {
    pub path: String,
    pub format_name: String,
    pub format_long_name: Option<String>,
    pub duration_secs: Option<f64>,
    pub bit_rate: Option<u64>,
    pub format_tags: Vec<MetadataEntry>,
    pub streams: Vec<StreamMetadata>,
    pub chapters: Vec<ChapterMetadata>,
    pub cover_art: Option<CoverArtInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum CoverArtAction {
    Keep,
    Remove,
    Replace { image_path: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamEdit {
    pub index: usize,
    pub tags: Vec<MetadataEntry>,
    pub dispositions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveMetadataRequest {
    pub input_path: String,
    pub output_path: Option<String>,
    pub overwrite: bool,
    pub format_tags: Vec<MetadataEntry>,
    pub streams: Vec<StreamEdit>,
    pub chapters: Vec<ChapterMetadata>,
    pub cover_art: CoverArtAction,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveMetadataResult {
    pub output_path: String,
    pub output_size_bytes: u64,
    pub overwritten: bool,
    pub elapsed_ms: u64,
}

fn parse_tags_object(val: Option<&Value>) -> Vec<MetadataEntry> {
    let Some(map) = val.and_then(Value::as_object) else {
        return Vec::new();
    };
    let mut entries: Vec<MetadataEntry> = map
        .iter()
        .filter_map(|(k, v)| {
            let value = match v {
                Value::String(s) => s.clone(),
                Value::Number(n) => n.to_string(),
                Value::Bool(b) => b.to_string(),
                _ => return None,
            };
            Some(MetadataEntry {
                key: k.clone(),
                value,
            })
        })
        .collect();
    entries.sort_by(|a, b| a.key.to_lowercase().cmp(&b.key.to_lowercase()));
    entries
}

fn parse_dispositions(stream: &Value) -> (Vec<String>, bool) {
    let Some(disp) = stream.get("disposition").and_then(Value::as_object) else {
        return (Vec::new(), false);
    };

    let is_attached_pic = disp
        .get("attached_pic")
        .and_then(Value::as_i64)
        .is_some_and(|v| v != 0);

    let active = EDITABLE_DISPOSITIONS
        .iter()
        .filter(|&&flag| disp.get(flag).and_then(Value::as_i64).is_some_and(|v| v != 0))
        .map(|&flag| flag.to_owned())
        .collect();

    (active, is_attached_pic)
}

fn format_stream_summary(stream: &Value, codec_type: &str, codec_name: Option<&str>) -> String {
    let mut parts: Vec<String> = Vec::new();
    if let Some(codec) = codec_name {
        parts.push(codec.to_uppercase());
    }

    match codec_type {
        "video" => {
            if let (Some(w), Some(h)) = (
                stream.get("width").and_then(Value::as_u64),
                stream.get("height").and_then(Value::as_u64),
            ) {
                parts.push(format!("{w}×{h}"));
            }
            if let Some(pix_fmt) = stream.get("pix_fmt").and_then(Value::as_str) {
                parts.push(pix_fmt.to_owned());
            }
        }
        "audio" => {
            if let Some(sr) = stream
                .get("sample_rate")
                .and_then(Value::as_str)
                .and_then(|s| s.parse::<u32>().ok())
            {
                let khz = sr as f64 / 1000.0;
                if (khz - khz.round()).abs() < 0.05 {
                    parts.push(format!("{} kHz", khz.round() as u32));
                } else {
                    parts.push(format!("{khz:.1} kHz"));
                }
            }
            if let Some(ch_layout) = stream.get("channel_layout").and_then(Value::as_str) {
                parts.push(ch_layout.to_owned());
            } else if let Some(ch) = stream.get("channels").and_then(Value::as_u64) {
                parts.push(format!("{ch} ch"));
            }
        }
        _ => {}
    }

    if parts.is_empty() {
        codec_type.to_uppercase()
    } else {
        parts.join(" · ")
    }
}

fn extract_attached_pic_data_url(path_str: &str, stream_index: usize) -> Option<String> {
    let out = ffmpeg_command()
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            path_str,
            "-map",
            &format!("0:{stream_index}"),
            "-frames:v",
            "1",
            "-vf",
            "scale='min(480,iw)':-2",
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
        Some(format!(
            "data:image/jpeg;base64,{}",
            encode_base64(&out.stdout)
        ))
    } else {
        None
    }
}

pub fn read_image_preview(image_path: &str) -> Result<String, String> {
    let path = Path::new(image_path);
    if !path.is_file() {
        return Err(crate::i18n::err_with(
            "errors.metadata.imageMissing",
            crate::i18n::params([crate::i18n::param_str("path", image_path)]),
        ));
    }

    // Use FFmpeg to scale down large cover art for a fast, lightweight UI preview
    let out = ffmpeg_command()
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            image_path,
            "-frames:v",
            "1",
            "-vf",
            "scale='min(480,iw)':-2",
            "-q:v",
            "4",
            "-f",
            "image2pipe",
            "-vcodec",
            "mjpeg",
            "pipe:1",
        ])
        .output()
        .map_err(|e| crate::i18n::err_error("errors.metadata.imagePreview", e))?;

    if out.status.success() && !out.stdout.is_empty() {
        return Ok(format!(
            "data:image/jpeg;base64,{}",
            encode_base64(&out.stdout)
        ));
    }

    // Fallback to raw base64 if small enough
    let bytes = fs::read(path)
        .map_err(|e| crate::i18n::err_error("errors.metadata.imageRead", e))?;
    let mime = match path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .as_deref()
    {
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        _ => "image/jpeg",
    };
    Ok(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

pub fn read_video_metadata(path_str: &str) -> Result<VideoMetadata, String> {
    let path = Path::new(path_str);
    if !path.is_file() {
        return Err(crate::i18n::err_with(
            "errors.fileNotFound",
            crate::i18n::params([crate::i18n::param_str("path", path_str)]),
        ));
    }

    ensure_ffmpeg_available()?;

    let output = ffprobe_command()
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            "-show_chapters",
            path_str,
        ])
        .output()
        .map_err(|e| format!("Failed to execute ffprobe: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        return Err(if stderr.is_empty() {
            crate::i18n::err("errors.metadata.ffprobeFailed")
        } else {
            format!("ffprobe error: {stderr}")
        });
    }

    let json: Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Failed to parse ffprobe output: {e}"))?;

    let format = json.get("format");
    let format_name = format
        .and_then(|f| f.get("format_name"))
        .and_then(Value::as_str)
        .unwrap_or("unknown")
        .to_owned();
    let format_long_name = format
        .and_then(|f| f.get("format_long_name"))
        .and_then(Value::as_str)
        .map(str::to_owned);
    let duration_secs = format
        .and_then(|f| f.get("duration"))
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<f64>().ok());
    let bit_rate = format
        .and_then(|f| f.get("bit_rate"))
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<u64>().ok());
    let format_tags = parse_tags_object(format.and_then(|f| f.get("tags")));

    let mut streams: Vec<StreamMetadata> = Vec::new();
    let mut cover_art: Option<CoverArtInfo> = None;

    if let Some(raw_streams) = json.get("streams").and_then(Value::as_array) {
        for (fallback_idx, stream) in raw_streams.iter().enumerate() {
            let index = stream
                .get("index")
                .and_then(Value::as_u64)
                .map(|v| v as usize)
                .unwrap_or(fallback_idx);
            let codec_type = stream
                .get("codec_type")
                .and_then(Value::as_str)
                .unwrap_or("unknown")
                .to_lowercase();
            let codec_name = stream
                .get("codec_name")
                .and_then(Value::as_str)
                .map(str::to_lowercase);
            let (dispositions, is_attached_pic) = parse_dispositions(stream);
            let tags = parse_tags_object(stream.get("tags"));
            let summary = format_stream_summary(stream, &codec_type, codec_name.as_deref());

            if is_attached_pic && cover_art.is_none() {
                let width = stream
                    .get("width")
                    .and_then(Value::as_u64)
                    .and_then(|v| u32::try_from(v).ok());
                let height = stream
                    .get("height")
                    .and_then(Value::as_u64)
                    .and_then(|v| u32::try_from(v).ok());
                let data_url = extract_attached_pic_data_url(path_str, index);
                cover_art = Some(CoverArtInfo {
                    stream_index: index,
                    codec_name: codec_name.clone(),
                    width,
                    height,
                    data_url,
                });
            }

            streams.push(StreamMetadata {
                index,
                codec_type,
                codec_name,
                summary,
                is_attached_pic,
                tags,
                dispositions,
            });
        }
    }

    let mut chapters: Vec<ChapterMetadata> = Vec::new();
    if let Some(raw_chapters) = json.get("chapters").and_then(Value::as_array) {
        for (i, ch) in raw_chapters.iter().enumerate() {
            let id = ch.get("id").and_then(Value::as_i64).unwrap_or(i as i64);
            let start_secs = ch
                .get("start_time")
                .and_then(Value::as_str)
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let end_secs = ch
                .get("end_time")
                .and_then(Value::as_str)
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(start_secs);
            let all_tags = parse_tags_object(ch.get("tags"));
            let mut title = String::new();
            let mut extra_tags = Vec::new();
            for entry in all_tags {
                if entry.key.eq_ignore_ascii_case("title") && title.is_empty() {
                    title = entry.value;
                } else {
                    extra_tags.push(entry);
                }
            }
            chapters.push(ChapterMetadata {
                id,
                start_secs,
                end_secs,
                title,
                tags: extra_tags,
            });
        }
    }

    Ok(VideoMetadata {
        path: path_str.to_owned(),
        format_name,
        format_long_name,
        duration_secs,
        bit_rate,
        format_tags,
        streams,
        chapters,
        cover_art,
    })
}

fn escape_ffmetadata_value(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '\\' | '=' | ';' | '#' => {
                out.push('\\');
                out.push(ch);
            }
            '\n' => {
                out.push('\\');
                out.push('\n');
            }
            '\r' => {}
            _ => out.push(ch),
        }
    }
    out
}

fn build_ffmetadata_chapters(chapters: &[ChapterMetadata]) -> String {
    let mut sorted: Vec<&ChapterMetadata> = chapters.iter().collect();
    sorted.sort_by(|a, b| {
        a.start_secs
            .partial_cmp(&b.start_secs)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let mut out = String::from(";FFMETADATA1\n");
    for ch in sorted {
        let start_ms = (ch.start_secs.max(0.0) * 1000.0).round() as i64;
        let end_ms = (ch.end_secs.max(ch.start_secs.max(0.0)) * 1000.0).round() as i64;
        out.push_str("\n[CHAPTER]\n");
        out.push_str("TIMEBASE=1/1000\n");
        out.push_str(&format!("START={start_ms}\n"));
        out.push_str(&format!("END={end_ms}\n"));
        if !ch.title.is_empty() {
            out.push_str(&format!("title={}\n", escape_ffmetadata_value(&ch.title)));
        }
        for tag in &ch.tags {
            let key = tag.key.trim();
            if !key.is_empty() && !key.eq_ignore_ascii_case("title") {
                out.push_str(&format!(
                    "{}={}\n",
                    escape_ffmetadata_value(key),
                    escape_ffmetadata_value(&tag.value)
                ));
            }
        }
    }
    out
}

fn sanitize_dispositions(dispositions: &[String]) -> Vec<String> {
    let allowed: HashSet<&str> = EDITABLE_DISPOSITIONS.iter().copied().collect();
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    for flag in dispositions {
        let normalized = flag.trim().to_lowercase();
        if allowed.contains(normalized.as_str()) && seen.insert(normalized.clone()) {
            result.push(normalized);
        }
    }
    result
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
    let backup = temp_sibling_path(destination, "meta-bak");
    fs::rename(destination, &backup)
        .map_err(|e| crate::i18n::err_error("errors.overwrite.prepare", e))?;

    if let Err(err) = fs::rename(temp_file, destination) {
        let _ = fs::rename(&backup, destination);
        return Err(crate::i18n::err_error("errors.overwrite.replace", err));
    }

    let _ = fs::remove_file(&backup);
    Ok(())
}

pub fn save_video_metadata<F>(
    request: &SaveMetadataRequest,
    mut on_progress: F,
) -> Result<SaveMetadataResult, String>
where
    F: FnMut(ProgressUpdate),
{
    ensure_ffmpeg_available()?;

    let input_path = Path::new(&request.input_path);
    if !input_path.is_file() {
        return Err(crate::i18n::err_with(
            "errors.inputNotFound",
            crate::i18n::params([crate::i18n::param_str("path", request.input_path.as_str())]),
        ));
    }

    let is_overwrite = request.overwrite
        || request
            .output_path
            .as_deref()
            .is_none_or(|out| out.trim().is_empty() || paths_match(&request.input_path, out));

    let final_output_path = if is_overwrite {
        request.input_path.clone()
    } else {
        request
            .output_path
            .clone()
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| crate::i18n::err("errors.outputPathRequired"))?
    };

    if let CoverArtAction::Replace { image_path } = &request.cover_art
        && !Path::new(image_path).is_file()
    {
        return Err(crate::i18n::err_with(
            "errors.metadata.coverMissing",
            crate::i18n::params([crate::i18n::param_str("path", image_path.as_str())]),
        ));
    }

    on_progress(ProgressUpdate::new(Some(0.0), "progress.metadata.inspecting"));

    let current = read_video_metadata(&request.input_path)?;
    let start = Instant::now();

    let mut temp_files: Vec<PathBuf> = Vec::new();
    let ffmpeg_target_path = if is_overwrite {
        let tmp = temp_sibling_path(Path::new(&final_output_path), "meta-tmp");
        temp_files.push(tmp.clone());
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
        "-i",
        &request.input_path,
    ]);

    let mut next_input_idx: usize = 1;

    let cover_input_idx = match &request.cover_art {
        CoverArtAction::Replace { image_path } => {
            cmd.args(["-i", image_path]);
            let idx = next_input_idx;
            next_input_idx += 1;
            Some((idx, image_path.as_str()))
        }
        _ => None,
    };

    let chapters_input_idx = if !request.chapters.is_empty() {
        let meta_path = std::env::temp_dir().join(format!(
            "video-tools-ffmeta-{}-{}.txt",
            std::process::id(),
            unique_stamp()
        ));
        let content = build_ffmetadata_chapters(&request.chapters);
        fs::write(&meta_path, content)
            .map_err(|e| crate::i18n::err_error("errors.metadata.chapterFile", e))?;
        temp_files.push(meta_path.clone());
        cmd.args(["-f", "ffmetadata", "-i"]).arg(&meta_path);
        let idx = next_input_idx;
        Some(idx)
    } else {
        None
    };

    let mut guard = TempPathsGuard(temp_files);

    // Map streams deterministically so output stream indices are exact
    let drop_old_cover = !matches!(request.cover_art, CoverArtAction::Keep);
    let mut out_idx_by_input_idx: HashMap<usize, usize> = HashMap::new();
    let mut next_out_idx: usize = 0;

    for stream in &current.streams {
        if drop_old_cover && stream.is_attached_pic {
            continue;
        }
        cmd.args(["-map", &format!("0:{}", stream.index)]);
        out_idx_by_input_idx.insert(stream.index, next_out_idx);
        next_out_idx += 1;
    }

    let new_cover_out_idx = if let Some((cover_in, _)) = cover_input_idx {
        cmd.args(["-map", &format!("{cover_in}:v:0")]);
        let idx = next_out_idx;
        Some(idx)
    } else {
        None
    };

    // Lossless stream copy for all streams
    cmd.args(["-c", "copy"]);

    // Configure replacement cover art stream codec & disposition
    if let (Some((_, image_path)), Some(out_idx)) = (cover_input_idx, new_cover_out_idx) {
        let img_ext = Path::new(image_path)
            .extension()
            .and_then(|e| e.to_str())
            .map(str::to_lowercase)
            .unwrap_or_default();
        if !matches!(img_ext.as_str(), "jpg" | "jpeg" | "png") {
            cmd.args([&format!("-c:{out_idx}"), "mjpeg"]);
        }
        cmd.args([&format!("-disposition:{out_idx}"), "attached_pic"]);
    }

    // Clear and apply container/global metadata
    cmd.args(["-map_metadata", "-1"]);
    for entry in &request.format_tags {
        let key = entry.key.trim();
        if !key.is_empty() {
            cmd.args(["-metadata", &format!("{key}={}", entry.value)]);
        }
    }

    // Clear and apply per-stream metadata & dispositions
    for stream_edit in &request.streams {
        let Some(&out_idx) = out_idx_by_input_idx.get(&stream_edit.index) else {
            continue;
        };
        cmd.args([&format!("-map_metadata:s:{out_idx}"), "-1"]);
        for entry in &stream_edit.tags {
            let key = entry.key.trim();
            if !key.is_empty() {
                cmd.args([
                    &format!("-metadata:s:{out_idx}"),
                    &format!("{key}={}", entry.value),
                ]);
            }
        }

        let clean_disps = sanitize_dispositions(&stream_edit.dispositions);
        let disp_arg = if clean_disps.is_empty() {
            "0".to_owned()
        } else {
            clean_disps.join("+")
        };
        cmd.args([&format!("-disposition:{out_idx}"), &disp_arg]);
    }

    // Apply or strip chapters
    if let Some(meta_in) = chapters_input_idx {
        cmd.args(["-map_chapters", &meta_in.to_string()]);
    } else {
        cmd.args(["-map_chapters", "-1"]);
    }

    // Container-specific flags to preserve custom tags and optimize playback
    let out_ext = Path::new(&final_output_path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_default();
    if matches!(out_ext.as_str(), "mp4" | "m4v" | "mov") {
        cmd.args(["-movflags", "+use_metadata_tags+faststart"]);
    }

    cmd.arg(&ffmpeg_target_path);

    let status_code = if is_overwrite {
        "progress.metadata.writingOverwrite"
    } else {
        "progress.metadata.writingNewFile"
    };

    on_progress(ProgressUpdate::new(Some(5.0), status_code));

    run_ffmpeg_with_progress(
        &mut cmd,
        current.duration_secs,
        &crate::i18n::err("errors.ffmpeg.writeMetadata"),
        |percent, speed| {
            on_progress(ProgressUpdate::new(percent, status_code).with_speed(speed));
        },
    )?;

    if is_overwrite {
        on_progress(ProgressUpdate::new(Some(99.0), "progress.common.replacingOriginal"));
        replace_file_safely(&ffmpeg_target_path, Path::new(&final_output_path))?;
        guard.0.retain(|p| p != &ffmpeg_target_path);
    }

    let output_size_bytes = fs::metadata(&final_output_path)
        .map(|m| m.len())
        .map_err(|e| crate::i18n::err_error("errors.outputMissing", e))?;

    Ok(SaveMetadataResult {
        output_path: final_output_path,
        output_size_bytes,
        overwritten: is_overwrite,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_ffmetadata_special_characters() {
        assert_eq!(
            escape_ffmetadata_value(r"Part 1 = Intro; #1\a"),
            r"Part 1 \= Intro\; \#1\\a"
        );
        assert_eq!(escape_ffmetadata_value("Line 1\nLine 2"), "Line 1\\\nLine 2");
    }

    #[test]
    fn builds_sorted_ffmetadata_chapters() {
        let chapters = vec![
            ChapterMetadata {
                id: 2,
                start_secs: 30.5,
                end_secs: 60.0,
                title: "Second".to_owned(),
                tags: vec![],
            },
            ChapterMetadata {
                id: 1,
                start_secs: 0.0,
                end_secs: 30.5,
                title: "Intro = Start".to_owned(),
                tags: vec![MetadataEntry {
                    key: "author".to_owned(),
                    value: "Jane".to_owned(),
                }],
            },
        ];

        let meta = build_ffmetadata_chapters(&chapters);
        assert!(meta.starts_with(";FFMETADATA1\n"));
        let first_idx = meta.find("START=0").unwrap();
        let second_idx = meta.find("START=30500").unwrap();
        assert!(first_idx < second_idx);
        assert!(meta.contains("title=Intro \\= Start\n"));
        assert!(meta.contains("author=Jane\n"));
    }

    #[test]
    fn sanitizes_dispositions_to_known_unique_flags() {
        let clean = sanitize_dispositions(&[
            "default".to_owned(),
            "FORCED".to_owned(),
            "default".to_owned(),
            "attached_pic".to_owned(),
            "unknown_flag".to_owned(),
        ]);
        assert_eq!(clean, vec!["default".to_owned(), "forced".to_owned()]);
    }
}
