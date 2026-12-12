use crate::settings;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn silent_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

pub fn ffmpeg_command() -> Command {
    let custom = settings::current_settings().ffmpeg_path;
    if custom.is_empty() {
        silent_command("ffmpeg")
    } else {
        silent_command(&custom)
    }
}

pub fn ffprobe_command() -> Command {
    let custom = settings::current_settings().ffprobe_path;
    if custom.is_empty() {
        silent_command("ffprobe")
    } else {
        silent_command(&custom)
    }
}

fn ffmpeg_execute_err(e: &std::io::Error) -> String {
    crate::i18n::err_with(
        "errors.ffmpeg.execute",
        crate::i18n::params([crate::i18n::param_str("error", e.to_string())]),
    )
}

/// Wraps raw ffmpeg stderr as a technical detail inside a translatable envelope.
fn ffmpeg_generic_err(detail: &str) -> String {
    crate::i18n::err_with(
        "errors.ffmpeg.generic",
        crate::i18n::params([crate::i18n::param_str("detail", detail)]),
    )
}

pub fn run_ffmpeg(cmd: &mut Command, fallback_err: &str) -> Result<Output, String> {
    let out = cmd
        .output()
        .map_err(|e| ffmpeg_execute_err(&e))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_owned();
        return Err(if stderr.is_empty() {
            fallback_err.to_owned()
        } else {
            ffmpeg_generic_err(&stderr)
        });
    }
    Ok(out)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressUpdate {
    pub percent: Option<f64>,
    /// i18n key resolved on the frontend (e.g. `progress.combine.losslessCopy`).
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub params: Option<serde_json::Map<String, serde_json::Value>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speed: Option<String>,
}

impl ProgressUpdate {
    pub fn new(percent: Option<f64>, code: impl Into<String>) -> Self {
        Self {
            percent,
            code: code.into(),
            params: None,
            speed: None,
        }
    }

    pub fn with_params(
        percent: Option<f64>,
        code: impl Into<String>,
        params: serde_json::Map<String, serde_json::Value>,
    ) -> Self {
        Self {
            percent,
            code: code.into(),
            params: Some(params),
            speed: None,
        }
    }

    pub fn with_speed(mut self, speed: Option<String>) -> Self {
        self.speed = speed;
        self
    }
}

/// Runs an FFmpeg command configured with `-progress pipe:1 -nostats` and invokes
/// `on_progress(percent, speed)` as FFmpeg emits progress blocks.
pub fn run_ffmpeg_with_progress<F>(
    cmd: &mut Command,
    total_duration_secs: Option<f64>,
    fallback_err: &str,
    mut on_progress: F,
) -> Result<(), String>
where
    F: FnMut(Option<f64>, Option<String>),
{
    let mut child = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| ffmpeg_execute_err(&e))?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to capture ffmpeg stdout.".to_owned())?;
    let mut stderr = child
        .stderr
        .take()
        .ok_or_else(|| "Failed to capture ffmpeg stderr.".to_owned())?;

    let stderr_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stderr.read_to_end(&mut buf);
        String::from_utf8_lossy(&buf).trim().to_owned()
    });

    let mut out_secs: Option<f64> = None;
    let mut speed: Option<String> = None;

    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        let Some((key, val)) = line.split_once('=') else {
            continue;
        };
        let val = val.trim();
        match key.trim() {
            "out_time_us" => {
                if let Ok(us) = val.parse::<i64>()
                    && us >= 0
                {
                    out_secs = Some(us as f64 / 1_000_000.0);
                }
            }
            "out_time_ms" => {
                if out_secs.is_none()
                    && let Ok(us) = val.parse::<i64>()
                    && us >= 0
                {
                    out_secs = Some(us as f64 / 1_000_000.0);
                }
            }
            "speed" => {
                if !val.is_empty() && !val.eq_ignore_ascii_case("N/A") {
                    speed = Some(val.to_owned());
                }
            }
            "progress" => {
                if val == "end" {
                    on_progress(Some(100.0), speed.clone());
                } else {
                    let pct = compute_progress_percent(out_secs, total_duration_secs);
                    on_progress(pct, speed.clone());
                }
            }
            _ => {}
        }
    }

    let status = child
        .wait()
        .map_err(|e| {
            crate::i18n::err_with(
                "errors.ffmpeg.wait",
                crate::i18n::params([crate::i18n::param_str("error", e.to_string())]),
            )
        })?;
    let stderr_text = stderr_handle.join().unwrap_or_default();

    if !status.success() {
        return Err(if stderr_text.is_empty() {
            fallback_err.to_owned()
        } else {
            ffmpeg_generic_err(&stderr_text)
        });
    }

    Ok(())
}

fn compute_progress_percent(out_secs: Option<f64>, total_duration_secs: Option<f64>) -> Option<f64> {
    let out = out_secs?;
    let total = total_duration_secs.filter(|&d| d.is_finite() && d > 0.0)?;
    Some(((out / total) * 100.0).clamp(0.0, 99.5))
}

pub fn ensure_ffmpeg_available() -> Result<(), String> {
    let status = check_ffmpeg_status();
    if !status.available {
        return Err(
            "FFmpeg was not found. Install FFmpeg on PATH or set a custom path in Settings."
                .to_owned(),
        );
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegStatus {
    pub available: bool,
    pub ffmpeg_version: Option<String>,
    pub ffprobe_available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoInfo {
    pub path: String,
    pub file_name: String,
    pub extension: String,
    pub size_bytes: u64,
    pub duration_secs: Option<f64>,
    pub video_codec: Option<String>,
    pub video_profile: Option<String>,
    pub pix_fmt: Option<String>,
    pub video_time_base: Option<String>,
    pub audio_codec: Option<String>,
    pub audio_sample_rate: Option<u32>,
    pub audio_channels: Option<u32>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fps: Option<f64>,
    pub thumbnail_data_url: Option<String>,
    pub probed: bool,
}

pub struct TempPathsGuard(pub Vec<PathBuf>);

impl Drop for TempPathsGuard {
    fn drop(&mut self) {
        for path in &self.0 {
            let _ = fs::remove_file(path);
        }
    }
}

pub fn unique_stamp() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0)
}

pub fn paths_match(a: &str, b: &str) -> bool {
    let pa = fs::canonicalize(a).unwrap_or_else(|_| PathBuf::from(a));
    let pb = fs::canonicalize(b).unwrap_or_else(|_| PathBuf::from(b));
    #[cfg(windows)]
    {
        pa.to_string_lossy()
            .eq_ignore_ascii_case(&pb.to_string_lossy())
    }
    #[cfg(not(windows))]
    {
        pa == pb
    }
}

pub fn check_ffmpeg_status() -> FfmpegStatus {
    let ffmpeg_version = ffmpeg_command()
        .arg("-version")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| {
            String::from_utf8(o.stdout)
                .ok()
                .and_then(|s| s.lines().next().map(str::to_owned))
        });

    let ffprobe_available = ffprobe_command()
        .arg("-version")
        .output()
        .is_ok_and(|o| o.status.success());

    FfmpegStatus {
        available: ffmpeg_version.is_some(),
        ffmpeg_version,
        ffprobe_available,
    }
}

pub fn probe_video(path_str: &str) -> Result<VideoInfo, String> {
    let path = Path::new(path_str);
    let metadata =
        fs::metadata(path).map_err(|e| format!("Cannot read '{path_str}': {e}"))?;
    if !metadata.is_file() {
        return Err(crate::i18n::err_with(
            "errors.notAFile",
            crate::i18n::params([crate::i18n::param_str("path", path_str)]),
        ));
    }

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(path_str)
        .to_owned();
    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_default();

    let mut info = VideoInfo {
        path: path_str.to_owned(),
        file_name,
        extension,
        size_bytes: metadata.len(),
        duration_secs: None,
        video_codec: None,
        video_profile: None,
        pix_fmt: None,
        video_time_base: None,
        audio_codec: None,
        audio_sample_rate: None,
        audio_channels: None,
        width: None,
        height: None,
        fps: None,
        thumbnail_data_url: None,
        probed: false,
    };

    let output = match ffprobe_command()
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
    {
        Ok(out) if out.status.success() => out,
        _ => return Ok(info),
    };

    let Ok(json) = serde_json::from_slice::<Value>(&output.stdout) else {
        return Ok(info);
    };

    if let Some(duration) = json
        .pointer("/format/duration")
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<f64>().ok())
    {
        info.duration_secs = Some(duration);
    }

    if let Some(streams) = json.get("streams").and_then(Value::as_array) {
        for stream in streams {
            let kind = stream.get("codec_type").and_then(Value::as_str);
            match kind {
                Some("video") if info.video_codec.is_none() => {
                    info.video_codec = stream
                        .get("codec_name")
                        .and_then(Value::as_str)
                        .map(str::to_lowercase);
                    info.video_profile = stream
                        .get("profile")
                        .and_then(Value::as_str)
                        .map(str::to_lowercase);
                    info.pix_fmt = stream
                        .get("pix_fmt")
                        .and_then(Value::as_str)
                        .map(str::to_lowercase);
                    info.video_time_base = stream
                        .get("time_base")
                        .and_then(Value::as_str)
                        .map(str::to_owned);
                    info.width = stream
                        .get("width")
                        .and_then(Value::as_u64)
                        .and_then(|v| u32::try_from(v).ok());
                    info.height = stream
                        .get("height")
                        .and_then(Value::as_u64)
                        .and_then(|v| u32::try_from(v).ok());
                    info.fps = stream
                        .get("avg_frame_rate")
                        .and_then(Value::as_str)
                        .and_then(parse_fraction)
                        .or_else(|| {
                            stream
                                .get("r_frame_rate")
                                .and_then(Value::as_str)
                                .and_then(parse_fraction)
                        });
                }
                Some("audio") if info.audio_codec.is_none() => {
                    info.audio_codec = stream
                        .get("codec_name")
                        .and_then(Value::as_str)
                        .map(str::to_lowercase);
                    info.audio_sample_rate = stream
                        .get("sample_rate")
                        .and_then(Value::as_str)
                        .and_then(|s| s.parse::<u32>().ok());
                    info.audio_channels = stream
                        .get("channels")
                        .and_then(Value::as_u64)
                        .and_then(|v| u32::try_from(v).ok());
                }
                _ => {}
            }
        }
    }

    info.thumbnail_data_url = extract_thumbnail(path_str, info.duration_secs);
    info.probed = true;
    Ok(info)
}

fn extract_thumbnail(path_str: &str, duration_secs: Option<f64>) -> Option<String> {
    let seek_secs = match duration_secs {
        Some(d) if d > 2.0 => 1.0_f64.min(d * 0.1),
        _ => 0.0,
    };

    let bytes = capture_frame_jpeg(path_str, seek_secs, 160, 6)
        .or_else(|| {
            (seek_secs > 0.0)
                .then(|| capture_frame_jpeg(path_str, 0.0, 160, 6))
                .flatten()
        })?;

    Some(format!("data:image/jpeg;base64,{}", encode_base64(&bytes)))
}

pub fn capture_frame_jpeg(
    path_str: &str,
    seek_secs: f64,
    max_width: u32,
    quality: u8,
) -> Option<Vec<u8>> {
    let clamped_seek = seek_secs.max(0.0);
    let scale_filter = format!("scale='min({max_width},iw)':-2:flags=fast_bilinear");
    let out = ffmpeg_command()
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            &format!("{clamped_seek:.3}"),
            "-i",
            path_str,
            "-frames:v",
            "1",
            "-vf",
            &scale_filter,
            "-q:v",
            &quality.to_string(),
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
}

pub fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3F) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3F) as usize] as char
        } else {
            '='
        });
    }
    out
}

pub fn container_supports_codecs(ext: &str, vcodec: Option<&str>, acodec: Option<&str>) -> bool {
    match ext {
        "mkv" => true,
        "mp4" | "m4v" => {
            let v_ok = matches!(
                vcodec,
                None | Some("h264" | "hevc" | "h265" | "av1" | "mpeg4" | "vp9")
            );
            let a_ok = matches!(
                acodec,
                None | Some("aac" | "mp3" | "ac3" | "eac3" | "opus" | "flac" | "alac")
            );
            v_ok && a_ok
        }
        "mov" => {
            let v_ok = matches!(
                vcodec,
                None | Some("h264" | "hevc" | "h265" | "prores" | "mpeg4" | "mjpeg")
            );
            let a_ok = matches!(
                acodec,
                None | Some("aac" | "mp3" | "alac" | "pcm_s16le" | "pcm_s24le" | "ac3")
            );
            v_ok && a_ok
        }
        "webm" => {
            let v_ok = matches!(vcodec, None | Some("vp8" | "vp9" | "av1"));
            let a_ok = matches!(acodec, None | Some("opus" | "vorbis"));
            v_ok && a_ok
        }
        "ts" | "m2ts" => {
            let v_ok = matches!(vcodec, None | Some("h264" | "hevc" | "mpeg2video"));
            let a_ok = matches!(acodec, None | Some("aac" | "mp3" | "ac3" | "eac3"));
            v_ok && a_ok
        }
        _ => false,
    }
}

fn parse_fraction(raw: &str) -> Option<f64> {
    let (num, den) = raw.split_once('/')?;
    let n: f64 = num.parse().ok()?;
    let d: f64 = den.parse().ok()?;
    if d > 0.0 && n > 0.0 {
        Some((n / d * 100.0).round() / 100.0)
    } else {
        None
    }
}
