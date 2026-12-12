use crate::ffmpeg::{
    ProgressUpdate, TempPathsGuard, VideoInfo, container_supports_codecs, ensure_ffmpeg_available,
    ffmpeg_command, paths_match, probe_video, run_ffmpeg_with_progress, unique_stamp,
};
use crate::settings;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CombineMode {
    LosslessCopy,
    Reencode,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CombineReason {
    NeedTwo,
    SameContainer { ext: String },
    MixedContainers { ext: String },
    AllMatch { ext: String, codecs: String },
    MixedMatch { ext: String, codecs: String },
    NormalizedTimebase { ext: String, codecs: String },
    Reencode { diffs: Vec<String> },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CombinePlan {
    pub output_extension: String,
    pub mode: CombineMode,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub reason: CombineReason,
    pub total_input_bytes: u64,
    pub total_duration_secs: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CombineResult {
    pub output_path: String,
    pub output_size_bytes: u64,
    pub mode: CombineMode,
    pub elapsed_ms: u64,
}

fn most_common_extension(videos: &[VideoInfo]) -> String {
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for v in videos {
        if !v.extension.is_empty() {
            *counts.entry(v.extension.as_str()).or_insert(0) += 1;
        }
    }
    videos
        .iter()
        .filter(|v| !v.extension.is_empty())
        .max_by_key(|v| counts.get(v.extension.as_str()).copied().unwrap_or(0))
        .map(|v| v.extension.clone())
        .unwrap_or_else(|| "mp4".to_owned())
}

fn can_use_ts_normalization(videos: &[VideoInfo]) -> bool {
    let Some(first) = videos.first() else {
        return false;
    };
    let v_ok = matches!(first.video_codec.as_deref(), Some("h264" | "hevc" | "h265"));
    let a_ok = matches!(
        first.audio_codec.as_deref(),
        None | Some("aac" | "mp3" | "ac3" | "eac3")
    );
    v_ok && a_ok
}

fn fps_matches(a: Option<f64>, b: Option<f64>) -> bool {
    match (a, b) {
        (Some(x), Some(y)) => (x - y).abs() <= 0.5,
        (None, None) => true,
        _ => false,
    }
}

fn collect_mismatches(videos: &[VideoInfo]) -> Vec<&'static str> {
    let Some(first) = videos.first() else {
        return Vec::new();
    };
    let mut diffs = Vec::new();

    if !videos.iter().all(|v| v.video_codec == first.video_codec) {
        diffs.push("video_codec");
    }
    if !videos.iter().all(|v| v.video_profile == first.video_profile) {
        diffs.push("codec_profile");
    }
    if !videos.iter().all(|v| v.pix_fmt == first.pix_fmt) {
        diffs.push("pixel_format");
    }
    if !videos
        .iter()
        .all(|v| v.width == first.width && v.height == first.height)
    {
        diffs.push("resolution");
    }
    if !videos.iter().all(|v| fps_matches(v.fps, first.fps)) {
        diffs.push("frame_rate");
    }
    if !videos.iter().all(|v| v.audio_codec == first.audio_codec) {
        diffs.push("audio_codec");
    }
    if !videos
        .iter()
        .all(|v| v.audio_sample_rate == first.audio_sample_rate)
    {
        diffs.push("audio_sample_rate");
    }
    if !videos
        .iter()
        .all(|v| v.audio_channels == first.audio_channels)
    {
        diffs.push("audio_channels");
    }

    diffs
}

fn codec_summary(first: &VideoInfo) -> String {
    match (&first.video_codec, &first.audio_codec) {
        (Some(v), Some(a)) => format!("{}/{}", v.to_uppercase(), a.to_uppercase()),
        (Some(v), None) => v.to_uppercase(),
        _ => String::new(),
    }
}

pub fn build_combine_plan(videos: &[VideoInfo]) -> CombinePlan {
    let total_input_bytes: u64 = videos.iter().map(|v| v.size_bytes).sum();
    let total_duration_secs =
        if videos.iter().all(|v| v.duration_secs.is_some()) && !videos.is_empty() {
            Some(videos.iter().filter_map(|v| v.duration_secs).sum())
        } else {
            None
        };

    if videos.is_empty() {
        return CombinePlan {
            output_extension: "mp4".to_owned(),
            mode: CombineMode::LosslessCopy,
            video_codec: None,
            audio_codec: None,
            reason: CombineReason::NeedTwo,
            total_input_bytes: 0,
            total_duration_secs: None,
        };
    }

    let first = &videos[0];
    let same_ext = videos.iter().all(|v| v.extension == first.extension);
    let all_probed = videos.iter().all(|v| v.probed);

    if !all_probed {
        let output_extension = if same_ext && !first.extension.is_empty() {
            first.extension.clone()
        } else {
            most_common_extension(videos)
        };
        let reason = if same_ext {
            CombineReason::SameContainer {
                ext: output_extension.clone(),
            }
        } else {
            CombineReason::MixedContainers {
                ext: output_extension.clone(),
            }
        };
        return CombinePlan {
            output_extension,
            mode: CombineMode::LosslessCopy,
            video_codec: first.video_codec.clone(),
            audio_codec: first.audio_codec.clone(),
            reason,
            total_input_bytes,
            total_duration_secs,
        };
    }

    let mut mismatches = collect_mismatches(videos);
    let same_time_base = videos
        .iter()
        .all(|v| v.video_time_base == first.video_time_base);

    if mismatches.is_empty() && (same_time_base || can_use_ts_normalization(videos)) {
        let preferred_ext = if same_ext && !first.extension.is_empty() {
            first.extension.clone()
        } else {
            let candidate = most_common_extension(videos);
            if container_supports_codecs(
                &candidate,
                first.video_codec.as_deref(),
                first.audio_codec.as_deref(),
            ) {
                candidate
            } else {
                "mkv".to_owned()
            }
        };

        let codecs = codec_summary(first);
        let reason = if !same_time_base {
            CombineReason::NormalizedTimebase {
                ext: preferred_ext.clone(),
                codecs,
            }
        } else if same_ext {
            CombineReason::AllMatch {
                ext: preferred_ext.clone(),
                codecs,
            }
        } else {
            CombineReason::MixedMatch {
                ext: preferred_ext.clone(),
                codecs,
            }
        };

        return CombinePlan {
            output_extension: preferred_ext,
            mode: CombineMode::LosslessCopy,
            video_codec: first.video_codec.clone(),
            audio_codec: first.audio_codec.clone(),
            reason,
            total_input_bytes,
            total_duration_secs,
        };
    }

    if !same_time_base && mismatches.is_empty() {
        mismatches.push("timebase");
    }

    CombinePlan {
        output_extension: "mp4".to_owned(),
        mode: CombineMode::Reencode,
        video_codec: Some("h264".to_owned()),
        audio_codec: if videos.iter().any(|v| v.audio_codec.is_some()) {
            Some("aac".to_owned())
        } else {
            None
        },
        reason: CombineReason::Reencode {
            diffs: mismatches.into_iter().map(str::to_owned).collect(),
        },
        total_input_bytes,
        total_duration_secs,
    }
}

fn format_concat_entry(path: &str) -> String {
    let normalized = if path.starts_with(r"\\") {
        path.to_owned()
    } else {
        path.replace('\\', "/")
    };
    let escaped = normalized.replace('\'', r"'\''");
    format!("file '{escaped}'")
}

pub fn combine_videos<F>(
    input_paths: &[String],
    output_path: &str,
    mut on_progress: F,
) -> Result<CombineResult, String>
where
    F: FnMut(ProgressUpdate),
{
    if input_paths.len() < 2 {
        return Err(crate::i18n::err("errors.combine.needTwo"));
    }

    for input in input_paths {
        if paths_match(input, output_path) {
            return Err(crate::i18n::err("errors.combine.outputOverwritesInput"));
        }
    }

    ensure_ffmpeg_available()?;

    on_progress(ProgressUpdate::new(Some(0.0), "progress.combine.inspecting"));

    let videos: Vec<VideoInfo> = input_paths
        .iter()
        .map(|p| probe_video(p))
        .collect::<Result<Vec<_>, _>>()?;
    let plan = build_combine_plan(&videos);

    let start = Instant::now();
    let out_ext = Path::new(output_path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_else(|| plan.output_extension.clone());

    match plan.mode {
        CombineMode::LosslessCopy => {
            let same_time_base = videos.first().is_some_and(|first| {
                videos.iter().all(|v| v.video_time_base == first.video_time_base)
            });
            if !same_time_base && can_use_ts_normalization(&videos) {
                run_lossless_ts_concat(
                    &videos,
                    output_path,
                    &out_ext,
                    plan.total_duration_secs,
                    &mut on_progress,
                )?;
            } else {
                run_lossless_concat(
                    &videos,
                    output_path,
                    &out_ext,
                    plan.total_duration_secs,
                    &mut on_progress,
                )?;
            }
        }
        CombineMode::Reencode => run_reencode_concat(
            &videos,
            output_path,
            &out_ext,
            plan.total_duration_secs,
            &mut on_progress,
        )?,
    }

    let output_size_bytes = fs::metadata(output_path)
        .map(|m| m.len())
        .map_err(|e| {
            crate::i18n::err_with(
                "errors.combine.outputMissing",
                crate::i18n::params([crate::i18n::param_str("error", e.to_string())]),
            )
        })?;

    Ok(CombineResult {
        output_path: output_path.to_owned(),
        output_size_bytes,
        mode: plan.mode,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}

fn manifest_err(e: std::io::Error) -> String {
    crate::i18n::err_with(
        "errors.combine.manifest",
        crate::i18n::params([crate::i18n::param_str("error", e.to_string())]),
    )
}

fn run_lossless_concat(
    videos: &[VideoInfo],
    output_path: &str,
    out_ext: &str,
    total_duration_secs: Option<f64>,
    on_progress: &mut dyn FnMut(ProgressUpdate),
) -> Result<(), String> {
    let list_path = std::env::temp_dir().join(format!(
        "video-tools-concat-{}-{}.txt",
        std::process::id(),
        unique_stamp()
    ));
    let _guard = TempPathsGuard(vec![list_path.clone()]);

    let list_content: String = videos
        .iter()
        .map(|v| format_concat_entry(&v.path))
        .collect::<Vec<_>>()
        .join("\n");
    fs::write(&list_path, list_content).map_err(manifest_err)?;

    let status_params = crate::i18n::params([crate::i18n::param_u64("count", videos.len() as u64)]);
    on_progress(ProgressUpdate::with_params(
        Some(0.0),
        "progress.combine.losslessCopy",
        status_params.clone(),
    ));

    let mut cmd = ffmpeg_command();
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-progress",
        "pipe:1",
        "-nostats",
    ])
    .args(["-fflags", "+genpts", "-f", "concat", "-safe", "0", "-i"])
    .arg(&list_path)
    .args(["-map", "0:v:0", "-map", "0:a:0?", "-c", "copy"])
    .args(["-avoid_negative_ts", "make_zero"]);

    if matches!(out_ext, "mp4" | "m4v" | "mov") {
        if matches!(
            videos.first().and_then(|v| v.video_codec.as_deref()),
            Some("hevc" | "h265")
        ) {
            cmd.args(["-tag:v", "hvc1"]);
        }
        cmd.args(["-movflags", "+faststart"]);
    }

    cmd.arg(output_path);

    run_ffmpeg_with_progress(
        &mut cmd,
        total_duration_secs,
        &crate::i18n::err("errors.ffmpeg.combineLossless"),
        |percent, speed| {
            on_progress(
                ProgressUpdate::with_params(
                    percent,
                    "progress.combine.losslessCopy",
                    status_params.clone(),
                )
                .with_speed(speed),
            );
        },
    )?;
    Ok(())
}

/// Losslessly remuxes H.264/HEVC clips through MPEG-TS so differing container
/// timebases are unified to 90 kHz before final muxing without re-encoding.
fn run_lossless_ts_concat(
    videos: &[VideoInfo],
    output_path: &str,
    out_ext: &str,
    total_duration_secs: Option<f64>,
    on_progress: &mut dyn FnMut(ProgressUpdate),
) -> Result<(), String> {
    let stamp = unique_stamp();
    let pid = std::process::id();
    let temp_dir = std::env::temp_dir();
    let mut temp_files = Vec::with_capacity(videos.len() + 1);

    let vcodec = videos.first().and_then(|v| v.video_codec.as_deref());
    let acodec = videos.first().and_then(|v| v.audio_codec.as_deref());
    let v_bsf = match vcodec {
        Some("h264") => Some("h264_mp4toannexb"),
        Some("hevc" | "h265") => Some("hevc_mp4toannexb"),
        _ => None,
    };

    let count = videos.len();
    let mut ts_paths = Vec::with_capacity(count);
    for (i, video) in videos.iter().enumerate() {
        let ts_path = temp_dir.join(format!("video-tools-seg-{pid}-{stamp}-{i}.ts"));
        temp_files.push(ts_path.clone());

        let prep_params = crate::i18n::params([
            crate::i18n::param_u64("index", (i + 1) as u64),
            crate::i18n::param_u64("count", count as u64),
        ]);
        let base_pct = (i as f64 / count as f64) * 70.0;
        let span_pct = 70.0 / count as f64;

        on_progress(ProgressUpdate::with_params(
            Some(base_pct),
            "progress.combine.normalizingClip",
            prep_params.clone(),
        ));

        let mut seg_cmd = ffmpeg_command();
        seg_cmd
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-progress",
                "pipe:1",
                "-nostats",
                "-i",
                &video.path,
            ])
            .args(["-map", "0:v:0", "-map", "0:a:0?", "-c", "copy"]);
        if let Some(bsf) = v_bsf {
            seg_cmd.args(["-bsf:v", bsf]);
        }
        seg_cmd.args(["-f", "mpegts"]).arg(&ts_path);

        run_ffmpeg_with_progress(
            &mut seg_cmd,
            video.duration_secs,
            &crate::i18n::err("errors.ffmpeg.prepareSegment"),
            |seg_pct, speed| {
                let mapped = seg_pct.map(|p| base_pct + (p / 100.0) * span_pct);
                on_progress(
                    ProgressUpdate::with_params(
                        mapped.or(Some(base_pct)),
                        "progress.combine.normalizingClip",
                        prep_params.clone(),
                    )
                    .with_speed(speed),
                );
            },
        )?;
        ts_paths.push(ts_path);
    }

    let list_path = temp_dir.join(format!("video-tools-tslist-{pid}-{stamp}.txt"));
    temp_files.push(list_path.clone());
    let _guard = TempPathsGuard(temp_files);

    let list_content: String = ts_paths
        .iter()
        .map(|p| format_concat_entry(&p.to_string_lossy()))
        .collect::<Vec<_>>()
        .join("\n");
    fs::write(&list_path, list_content).map_err(manifest_err)?;

    let mux_params = crate::i18n::params([crate::i18n::param_u64("count", count as u64)]);
    on_progress(ProgressUpdate::with_params(
        Some(70.0),
        "progress.combine.stitching",
        mux_params.clone(),
    ));

    let mut cmd = ffmpeg_command();
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-progress",
        "pipe:1",
        "-nostats",
    ])
    .args(["-fflags", "+genpts", "-f", "concat", "-safe", "0", "-i"])
    .arg(&list_path)
    .args(["-map", "0:v:0", "-map", "0:a:0?", "-c", "copy"])
    .args(["-avoid_negative_ts", "make_zero"]);

    if matches!(out_ext, "mp4" | "m4v" | "mov") {
        if acodec == Some("aac") {
            cmd.args(["-bsf:a", "aac_adtstoasc"]);
        }
        if matches!(vcodec, Some("hevc" | "h265")) {
            cmd.args(["-tag:v", "hvc1"]);
        }
        cmd.args(["-movflags", "+faststart"]);
    }

    cmd.arg(output_path);

    run_ffmpeg_with_progress(
        &mut cmd,
        total_duration_secs,
        &crate::i18n::err("errors.ffmpeg.combineLossless"),
        |mux_pct, speed| {
            let mapped = mux_pct.map(|p| 70.0 + (p / 100.0) * 30.0);
            on_progress(
                ProgressUpdate::with_params(mapped, "progress.combine.stitching", mux_params.clone())
                    .with_speed(speed),
            );
        },
    )?;
    Ok(())
}

fn run_reencode_concat(
    videos: &[VideoInfo],
    output_path: &str,
    out_ext: &str,
    total_duration_secs: Option<f64>,
    on_progress: &mut dyn FnMut(ProgressUpdate),
) -> Result<(), String> {
    let target_w = videos.first().and_then(|v| v.width).unwrap_or(1920);
    let target_h = videos.first().and_then(|v| v.height).unwrap_or(1080);
    let target_fps = videos
        .first()
        .and_then(|v| v.fps)
        .filter(|&f| f > 1.0 && f <= 240.0)
        .unwrap_or(30.0);
    let any_audio = videos.iter().any(|v| v.audio_codec.is_some());

    let status_params = crate::i18n::params([crate::i18n::param_u64("count", videos.len() as u64)]);
    on_progress(ProgressUpdate::with_params(
        Some(0.0),
        "progress.combine.encoding",
        status_params.clone(),
    ));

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

    for video in videos {
        cmd.args(["-i", &video.path]);
    }

    let mut filter_parts = Vec::new();
    let mut concat_inputs = String::new();

    for (i, video) in videos.iter().enumerate() {
        filter_parts.push(format!(
            "[{i}:v]fps={target_fps:.2},scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,setpts=PTS-STARTPTS[v{i}]"
        ));

        if any_audio {
            if video.audio_codec.is_some() {
                filter_parts.push(format!(
                    "[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[a{i}]"
                ));
            } else {
                let dur = video.duration_secs.unwrap_or(1.0);
                filter_parts.push(format!(
                    "anullsrc=r=48000:cl=stereo:d={dur:.3},asetpts=PTS-STARTPTS[a{i}]"
                ));
            }
            concat_inputs.push_str(&format!("[v{i}][a{i}]"));
        } else {
            concat_inputs.push_str(&format!("[v{i}]"));
        }
    }

    let n = videos.len();
    if any_audio {
        filter_parts.push(format!(
            "{concat_inputs}concat=n={n}:v=1:a=1[outv][outa]"
        ));
    } else {
        filter_parts.push(format!("{concat_inputs}concat=n={n}:v=1:a=0[outv]"));
    }

    cmd.args(["-filter_complex", &filter_parts.join(";")])
        .args(["-map", "[outv]"]);

    if any_audio {
        cmd.args(["-map", "[outa]"]);
    }

    let app_settings = settings::current_settings();
    let audio_bitrate = app_settings.audio_bitrate_arg();

    if out_ext == "webm" {
        let vp9_crf = app_settings.vp9_crf().to_string();
        cmd.args(["-c:v", "libvpx-vp9", "-crf", &vp9_crf, "-b:v", "0"]);
        if any_audio {
            cmd.args(["-c:a", "libopus", "-b:a", &audio_bitrate]);
        }
    } else {
        let crf = app_settings.video_crf.to_string();
        let preset = app_settings.encoding_preset.as_ffmpeg_str();
        cmd.args([
            "-c:v",
            "libx264",
            "-profile:v",
            "high",
            "-level",
            "4.1",
            "-crf",
            &crf,
            "-preset",
            preset,
            "-pix_fmt",
            "yuv420p",
        ]);
        if any_audio {
            cmd.args([
                "-c:a",
                "aac",
                "-b:a",
                &audio_bitrate,
                "-ar",
                "48000",
                "-ac",
                "2",
            ]);
        }
        if matches!(out_ext, "mp4" | "m4v" | "mov") {
            cmd.args(["-movflags", "+faststart"]);
        }
    }

    cmd.arg(output_path);

    run_ffmpeg_with_progress(
        &mut cmd,
        total_duration_secs,
        &crate::i18n::err("errors.ffmpeg.combine"),
        |percent, speed| {
            on_progress(
                ProgressUpdate::with_params(percent, "progress.combine.encoding", status_params.clone())
                    .with_speed(speed),
            );
        },
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn clip(ext: &str, vcodec: Option<&str>, acodec: Option<&str>, bytes: u64) -> VideoInfo {
        VideoInfo {
            path: format!("C:/videos/clip.{ext}"),
            file_name: format!("clip.{ext}"),
            extension: ext.to_owned(),
            size_bytes: bytes,
            duration_secs: Some(10.0),
            video_codec: vcodec.map(str::to_owned),
            video_profile: Some("high".to_owned()),
            pix_fmt: Some("yuv420p".to_owned()),
            video_time_base: Some("1/90000".to_owned()),
            audio_codec: acodec.map(str::to_owned),
            audio_sample_rate: Some(48000),
            audio_channels: Some(2),
            width: Some(1920),
            height: Some(1080),
            fps: Some(30.0),
            thumbnail_data_url: None,
            probed: true,
        }
    }

    #[test]
    fn identical_format_uses_lossless_copy() {
        let plan = build_combine_plan(&[
            clip("mp4", Some("h264"), Some("aac"), 1000),
            clip("mp4", Some("h264"), Some("aac"), 2000),
        ]);
        assert_eq!(plan.mode, CombineMode::LosslessCopy);
        assert_eq!(plan.output_extension, "mp4");
        assert_eq!(plan.total_input_bytes, 3000);
    }

    #[test]
    fn mixed_containers_same_streams_uses_lossless_copy() {
        let plan = build_combine_plan(&[
            clip("mp4", Some("h264"), Some("aac"), 1000),
            clip("mov", Some("h264"), Some("aac"), 1000),
            clip("mp4", Some("h264"), Some("aac"), 1000),
        ]);
        assert_eq!(plan.mode, CombineMode::LosslessCopy);
        assert_eq!(plan.output_extension, "mp4");
    }

    #[test]
    fn differing_timebase_still_uses_lossless_copy_for_h264() {
        let mut second = clip("mp4", Some("h264"), Some("aac"), 1000);
        second.video_time_base = Some("1/15360".to_owned());
        let plan = build_combine_plan(&[clip("mp4", Some("h264"), Some("aac"), 1000), second]);
        assert_eq!(plan.mode, CombineMode::LosslessCopy);
        assert!(matches!(plan.reason, CombineReason::NormalizedTimebase { .. }));
    }

    #[test]
    fn differing_resolution_reencodes_to_universal_mp4() {
        let mut second = clip("mp4", Some("h264"), Some("aac"), 1000);
        second.width = Some(1280);
        second.height = Some(720);
        let plan = build_combine_plan(&[clip("mp4", Some("h264"), Some("aac"), 1000), second]);
        assert_eq!(plan.mode, CombineMode::Reencode);
        assert_eq!(plan.output_extension, "mp4");
        assert!(matches!(
            &plan.reason,
            CombineReason::Reencode { diffs } if diffs.iter().any(|d| d == "resolution")
        ));
    }

    #[test]
    fn mixed_codecs_auto_selects_universal_mp4() {
        let plan = build_combine_plan(&[
            clip("mp4", Some("h264"), Some("aac"), 1000),
            clip("mkv", Some("hevc"), Some("opus"), 1500),
        ]);
        assert_eq!(plan.mode, CombineMode::Reencode);
        assert_eq!(plan.output_extension, "mp4");
        assert_eq!(plan.video_codec.as_deref(), Some("h264"));
        assert_eq!(plan.audio_codec.as_deref(), Some("aac"));
    }

    #[test]
    fn concat_entry_escapes_windows_paths_and_quotes() {
        assert_eq!(
            format_concat_entry(r"C:\My Videos\Bob's Clip.mp4"),
            r"file 'C:/My Videos/Bob'\''s Clip.mp4'"
        );
    }
}
