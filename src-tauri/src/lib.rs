mod combine;
mod ffmpeg;
mod frames;
mod i18n;
mod metadata;
mod preview;
mod settings;
mod thumbnails;
mod transform;

use combine::{CombinePlan, CombineResult};
use ffmpeg::{FfmpegStatus, ProgressUpdate, VideoInfo};
use frames::{FrameExtractRequest, FrameExtractResult};
use metadata::{SaveMetadataRequest, SaveMetadataResult, VideoMetadata};
use preview::{CreatePreviewRequest, CreatePreviewResult, PreviewPlan};
use settings::AppSettings;
use tauri::ipc::Channel;
use thumbnails::{FixThumbnailsRequest, FixThumbnailsResult, ThumbnailAnalysis};
use transform::{
    TransformAnalysis, TransformPreviewRequest, TransformVideoRequest, TransformVideoResult,
};

#[tauri::command]
async fn check_ffmpeg() -> Result<FfmpegStatus, String> {
    tauri::async_runtime::spawn_blocking(ffmpeg::check_ffmpeg_status)
        .await
        .map_err(|e| i18n::err_error("errors.taskFailed", e))
}

#[tauri::command]
async fn probe_videos(paths: Vec<String>) -> Result<Vec<VideoInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        paths
            .iter()
            .map(|p| ffmpeg::probe_video(p))
            .collect::<Result<Vec<_>, _>>()
    })
    .await
    .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
fn plan_combine(videos: Vec<VideoInfo>) -> CombinePlan {
    combine::build_combine_plan(&videos)
}

#[tauri::command]
async fn combine_videos(
    input_paths: Vec<String>,
    output_path: String,
    on_progress: Channel<ProgressUpdate>,
) -> Result<CombineResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        combine::combine_videos(&input_paths, &output_path, |update| {
            let _ = on_progress.send(update);
        })
    })
    .await
    .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
async fn extract_frames(
    request: FrameExtractRequest,
    on_progress: Channel<ProgressUpdate>,
) -> Result<FrameExtractResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        frames::extract_frames(&request, |update| {
            let _ = on_progress.send(update);
        })
    })
    .await
    .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
fn plan_preview(
    source_duration_secs: f64,
    total_duration_secs: f64,
    segment_duration_secs: f64,
) -> Result<PreviewPlan, String> {
    preview::build_preview_plan(
        source_duration_secs,
        total_duration_secs,
        segment_duration_secs,
    )
}

#[tauri::command]
async fn create_preview(
    request: CreatePreviewRequest,
    on_progress: Channel<ProgressUpdate>,
) -> Result<CreatePreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        preview::create_preview(&request, |update| {
            let _ = on_progress.send(update);
        })
    })
    .await
    .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
async fn read_video_metadata(path: String) -> Result<VideoMetadata, String> {
    tauri::async_runtime::spawn_blocking(move || metadata::read_video_metadata(&path))
        .await
        .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
async fn save_video_metadata(
    request: SaveMetadataRequest,
    on_progress: Channel<ProgressUpdate>,
) -> Result<SaveMetadataResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        metadata::save_video_metadata(&request, |update| {
            let _ = on_progress.send(update);
        })
    })
    .await
    .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
async fn analyze_transform(input_path: String) -> Result<TransformAnalysis, String> {
    tauri::async_runtime::spawn_blocking(move || transform::analyze_transform(&input_path))
        .await
        .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
async fn preview_transform_frame(request: TransformPreviewRequest) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || transform::preview_transform_frame(&request))
        .await
        .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
async fn transform_video(
    request: TransformVideoRequest,
    on_progress: Channel<ProgressUpdate>,
) -> Result<TransformVideoResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        transform::transform_video(&request, |update| {
            let _ = on_progress.send(update);
        })
    })
    .await
    .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
async fn analyze_thumbnails(input_path: String) -> Result<ThumbnailAnalysis, String> {
    tauri::async_runtime::spawn_blocking(move || thumbnails::analyze_thumbnails(&input_path))
        .await
        .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
async fn fix_thumbnails(
    request: FixThumbnailsRequest,
    on_progress: Channel<ProgressUpdate>,
) -> Result<FixThumbnailsResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        thumbnails::fix_thumbnails(&request, |update| {
            let _ = on_progress.send(update);
        })
    })
    .await
    .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
fn get_settings() -> Result<AppSettings, String> {
    Ok(settings::current_settings())
}

#[tauri::command]
async fn save_settings(
    app: tauri::AppHandle,
    next_settings: AppSettings,
) -> Result<AppSettings, String> {
    tauri::async_runtime::spawn_blocking(move || settings::save_settings(&app, next_settings))
        .await
        .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[tauri::command]
async fn reset_settings(app: tauri::AppHandle) -> Result<AppSettings, String> {
    tauri::async_runtime::spawn_blocking(move || settings::reset_settings(&app))
        .await
        .map_err(|e| i18n::err_error("errors.taskFailed", e))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            settings::init(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            check_ffmpeg,
            get_settings,
            save_settings,
            reset_settings,
            probe_videos,
            plan_combine,
            combine_videos,
            extract_frames,
            plan_preview,
            create_preview,
            read_video_metadata,
            save_video_metadata,
            analyze_transform,
            preview_transform_frame,
            transform_video,
            analyze_thumbnails,
            fix_thumbnails
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
