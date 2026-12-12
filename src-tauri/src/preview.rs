use crate::ffmpeg::{
    ProgressUpdate, ensure_ffmpeg_available, ffmpeg_command, paths_match, probe_video,
    run_ffmpeg_with_progress,
};
use crate::settings;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::time::Instant;

const MAX_SEGMENTS: usize = 60;
const MIN_REMAINDER_SECS: f64 = 0.25;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PreviewSegment {
    pub index: usize,
    pub start_secs: f64,
    pub duration_secs: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewPlan {
    pub segments: Vec<PreviewSegment>,
    pub total_duration_secs: f64,
    pub segment_count: usize,
    pub source_duration_secs: f64,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatePreviewRequest {
    pub input_path: String,
    pub output_path: String,
    pub total_duration_secs: f64,
    pub segment_duration_secs: f64,
    #[serde(default = "default_true")]
    pub include_audio: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatePreviewResult {
    pub output_path: String,
    pub output_size_bytes: u64,
    pub segment_count: usize,
    pub preview_duration_secs: f64,
    pub elapsed_ms: u64,
}

fn round_ms(secs: f64) -> f64 {
    (secs * 1000.0).round() / 1000.0
}

pub fn build_preview_plan(
    source_duration_secs: f64,
    total_duration_secs: f64,
    segment_duration_secs: f64,
) -> Result<PreviewPlan, String> {
    if !source_duration_secs.is_finite() || source_duration_secs <= 0.0 {
        return Err(crate::i18n::err("errors.preview.noDuration"));
    }
    if !total_duration_secs.is_finite() || total_duration_secs <= 0.0 {
        return Err(crate::i18n::err("errors.preview.lengthInvalid"));
    }
    if !segment_duration_secs.is_finite() || segment_duration_secs <= 0.0 {
        return Err(crate::i18n::err("errors.preview.segmentInvalid"));
    }
    if total_duration_secs > source_duration_secs + 0.001 {
        return Err(crate::i18n::err_with(
            "errors.preview.exceedsSource",
            crate::i18n::params([
                crate::i18n::param_str("preview", format!("{total_duration_secs:.1}")),
                crate::i18n::param_str("source", format!("{source_duration_secs:.1}")),
            ]),
        ));
    }

    let clamped_total = total_duration_secs.min(source_duration_secs);

    let mut durations: Vec<f64> = if segment_duration_secs >= clamped_total {
        vec![clamped_total]
    } else {
        let full_count = (clamped_total / segment_duration_secs).floor() as usize;
        let remainder = clamped_total - (full_count as f64) * segment_duration_secs;
        let mut list = vec![segment_duration_secs; full_count];
        if remainder >= MIN_REMAINDER_SECS {
            list.push(remainder);
        }
        if list.is_empty() {
            list.push(clamped_total);
        }
        list
    };

    if durations.len() > MAX_SEGMENTS {
        return Err(crate::i18n::err_with(
            "errors.preview.tooManySegments",
            crate::i18n::params([
                crate::i18n::param_u64("count", durations.len() as u64),
                crate::i18n::param_u64("max", MAX_SEGMENTS as u64),
            ]),
        ));
    }

    let actual_total: f64 = durations.iter().sum();
    let mut segments = Vec::with_capacity(durations.len());
    let mut cursor = 0.0_f64;

    for (index, seg_dur) in durations.drain(..).enumerate() {
        let slot = source_duration_secs * (seg_dur / actual_total);
        let max_start = (source_duration_secs - seg_dur).max(0.0);
        let start = (cursor + (slot - seg_dur) * 0.5).clamp(0.0, max_start);
        segments.push(PreviewSegment {
            index,
            start_secs: round_ms(start),
            duration_secs: round_ms(seg_dur),
        });
        cursor += slot;
    }

    Ok(PreviewPlan {
        segment_count: segments.len(),
        total_duration_secs: round_ms(actual_total),
        source_duration_secs,
        segments,
    })
}

pub fn create_preview<F>(
    req: &CreatePreviewRequest,
    mut on_progress: F,
) -> Result<CreatePreviewResult, String>
where
    F: FnMut(ProgressUpdate),
{
    let input = Path::new(&req.input_path);
    if !input.is_file() {
        return Err(crate::i18n::err_with(
            "errors.inputMissing",
            crate::i18n::params([crate::i18n::param_str("path", req.input_path.as_str())]),
        ));
    }

    if paths_match(&req.input_path, &req.output_path) {
        return Err(crate::i18n::err("errors.preview.outputOverwritesSource"));
    }

    ensure_ffmpeg_available()?;

    on_progress(ProgressUpdate::new(Some(0.0), "progress.preview.inspecting"));

    let info = probe_video(&req.input_path)?;
    let source_duration = info
        .duration_secs
        .filter(|&d| d.is_finite() && d > 0.0)
        .ok_or_else(|| crate::i18n::err("errors.preview.noDurationCreate"))?;

    let plan = build_preview_plan(
        source_duration,
        req.total_duration_secs,
        req.segment_duration_secs,
    )?;

    let start = Instant::now();
    let use_audio = req.include_audio && info.audio_codec.is_some();
    let out_ext = Path::new(&req.output_path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_else(|| "mp4".to_owned());

    let status_params =
        crate::i18n::params([crate::i18n::param_u64("count", plan.segment_count as u64)]);
    on_progress(ProgressUpdate::with_params(
        Some(0.0),
        "progress.preview.creating",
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

    for seg in &plan.segments {
        cmd.args([
            "-ss",
            &format!("{:.3}", seg.start_secs),
            "-t",
            &format!("{:.3}", seg.duration_secs),
            "-i",
            &req.input_path,
        ]);
    }

    let (filter_complex, video_map, audio_map) = build_filter_graph(plan.segments.len(), use_audio);
    cmd.args(["-filter_complex", &filter_complex])
        .args(["-map", &video_map]);
    if let Some(a_map) = &audio_map {
        cmd.args(["-map", a_map]);
    }

    let app_settings = settings::current_settings();
    let audio_bitrate = app_settings.audio_bitrate_arg();

    if out_ext == "webm" {
        let vp9_crf = app_settings.vp9_crf().to_string();
        cmd.args(["-c:v", "libvpx-vp9", "-crf", &vp9_crf, "-b:v", "0"]);
        if use_audio {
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
        if use_audio {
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
        if matches!(out_ext.as_str(), "mp4" | "m4v" | "mov") {
            cmd.args(["-movflags", "+faststart"]);
        }
    }

    cmd.arg(&req.output_path);

    run_ffmpeg_with_progress(
        &mut cmd,
        Some(plan.total_duration_secs),
        &crate::i18n::err("errors.ffmpeg.createPreview"),
        |percent, speed| {
            on_progress(
                ProgressUpdate::with_params(percent, "progress.preview.creating", status_params.clone())
                    .with_speed(speed),
            );
        },
    )?;

    let output_size_bytes = fs::metadata(&req.output_path)
        .map(|m| m.len())
        .map_err(|e| crate::i18n::err_error("errors.preview.outputMissing", e))?;

    Ok(CreatePreviewResult {
        output_path: req.output_path.clone(),
        output_size_bytes,
        segment_count: plan.segment_count,
        preview_duration_secs: plan.total_duration_secs,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}

fn build_filter_graph(
    segment_count: usize,
    use_audio: bool,
) -> (String, String, Option<String>) {
    let mut parts = Vec::with_capacity(segment_count * 2 + 1);
    let mut concat_inputs = String::new();

    for i in 0..segment_count {
        parts.push(format!(
            "[{i}:v:0]scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p,setpts=PTS-STARTPTS[v{i}]"
        ));
        if use_audio {
            parts.push(format!(
                "[{i}:a:0]aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[a{i}]"
            ));
            concat_inputs.push_str(&format!("[v{i}][a{i}]"));
        } else {
            concat_inputs.push_str(&format!("[v{i}]"));
        }
    }

    if segment_count == 1 {
        let audio_map = use_audio.then(|| "[a0]".to_owned());
        return (parts.join(";"), "[v0]".to_owned(), audio_map);
    }

    if use_audio {
        parts.push(format!(
            "{concat_inputs}concat=n={segment_count}:v=1:a=1[outv][outa]"
        ));
        (
            parts.join(";"),
            "[outv]".to_owned(),
            Some("[outa]".to_owned()),
        )
    } else {
        parts.push(format!(
            "{concat_inputs}concat=n={segment_count}:v=1:a=0[outv]"
        ));
        (parts.join(";"), "[outv]".to_owned(), None)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evenly_distributes_five_three_second_segments() {
        let plan = build_preview_plan(100.0, 15.0, 3.0).unwrap();
        assert_eq!(plan.segment_count, 5);
        assert_eq!(plan.total_duration_secs, 15.0);
        let starts: Vec<f64> = plan.segments.iter().map(|s| s.start_secs).collect();
        assert_eq!(starts, vec![8.5, 28.5, 48.5, 68.5, 88.5]);
        assert!(plan.segments.iter().all(|s| s.duration_secs == 3.0));
    }

    #[test]
    fn handles_non_divisible_preview_length_with_remainder() {
        let plan = build_preview_plan(100.0, 10.0, 3.0).unwrap();
        assert_eq!(plan.segment_count, 4);
        assert_eq!(plan.total_duration_secs, 10.0);
        let durs: Vec<f64> = plan.segments.iter().map(|s| s.duration_secs).collect();
        assert_eq!(durs, vec![3.0, 3.0, 3.0, 1.0]);
        for pair in plan.segments.windows(2) {
            assert!(pair[0].start_secs + pair[0].duration_secs <= pair[1].start_secs);
        }
    }

    #[test]
    fn handles_segment_longer_than_total_preview() {
        let plan = build_preview_plan(60.0, 10.0, 15.0).unwrap();
        assert_eq!(plan.segment_count, 1);
        assert_eq!(plan.segments[0].start_secs, 25.0);
        assert_eq!(plan.segments[0].duration_secs, 10.0);
    }

    #[test]
    fn rejects_preview_longer_than_video() {
        assert!(build_preview_plan(10.0, 15.0, 3.0).is_err());
    }

    #[test]
    fn rejects_too_many_segments() {
        assert!(build_preview_plan(600.0, 100.0, 1.0).is_err());
    }

    #[test]
    fn filter_graph_for_multi_segment_with_and_without_audio() {
        let (graph, vmap, amap) = build_filter_graph(3, true);
        assert_eq!(vmap, "[outv]");
        assert_eq!(amap.as_deref(), Some("[outa]"));
        assert!(graph.contains("concat=n=3:v=1:a=1[outv][outa]"));

        let (graph_no_a, vmap_no_a, amap_no_a) = build_filter_graph(3, false);
        assert_eq!(vmap_no_a, "[outv]");
        assert!(amap_no_a.is_none());
        assert!(graph_no_a.contains("concat=n=3:v=1:a=0[outv]"));
    }
}
