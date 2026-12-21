import { useCallback, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { useTranslation } from "react-i18next";
import { pickVideoFiles } from "../components/VideoDropzone/VideoDropzone";
import { translateBackendError } from "../i18n/messages";
import { type VideoInfo, probeVideos } from "../lib/ffmpeg";

interface UseSingleVideoOptions<TExtra> {
  dialogTitle: string;
  analyze?: (path: string) => Promise<TExtra>;
  onBeforeLoad?: () => void;
  onLoaded?: (video: VideoInfo | null, extra: TExtra) => void;
  onClear?: () => void;
  onError: (message: string) => void;
}

/**
 * Handles loading, replacing, refreshing, and clearing a single video file
 * with an optional parallel analysis step.
 */
export const useSingleVideo = <TExtra = undefined>({
  dialogTitle,
  analyze,
  onBeforeLoad,
  onLoaded,
  onClear,
  onError,
}: UseSingleVideoOptions<TExtra>) => {
  const { t } = useTranslation();
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [extra, setExtra] = useState<TExtra | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const analyzeRef = useRef(analyze);
  analyzeRef.current = analyze;
  const onBeforeLoadRef = useRef(onBeforeLoad);
  onBeforeLoadRef.current = onBeforeLoad;
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;
  const onClearRef = useRef(onClear);
  onClearRef.current = onClear;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const probeAndAnalyze = useCallback(async (path: string) => {
    const analyzeFn = analyzeRef.current;
    if (analyzeFn) {
      const [[probed], nextExtra] = await Promise.all([
        probeVideos([path]),
        analyzeFn(path),
      ]);
      if (probed) setVideo(probed);
      setExtra(nextExtra);
      onLoadedRef.current?.(probed ?? null, nextExtra);
      return;
    }

    const [probed] = await probeVideos([path]);
    if (probed) setVideo(probed);
    onLoadedRef.current?.(probed ?? null, undefined as TExtra);
  }, []);

  const loadFromPaths = useCallback(
    async (paths: string[]) => {
      const [first] = paths;
      if (!first) return;
      onBeforeLoadRef.current?.();
      setIsLoading(true);
      try {
        await probeAndAnalyze(first);
      } catch (err) {
        onErrorRef.current(translateBackendError(t, err));
      } finally {
        setIsLoading(false);
      }
    },
    [probeAndAnalyze, t],
  );

  const pickNewVideo = useCallback(async () => {
    if (!isTauri()) {
      onErrorRef.current(t("errors.tauriRequired"));
      return;
    }
    const paths = await pickVideoFiles({
      multiple: false,
      title: dialogTitle,
    });
    if (paths?.length) {
      await loadFromPaths(paths);
    }
  }, [dialogTitle, loadFromPaths, t]);

  const refresh = useCallback(
    async (path: string) => {
      try {
        await probeAndAnalyze(path);
      } catch {
        // Keep result banner even if refresh fails
      }
    },
    [probeAndAnalyze],
  );

  const clear = useCallback(() => {
    setVideo(null);
    setExtra(null);
    onClearRef.current?.();
  }, []);

  return {
    video,
    extra,
    isLoading,
    loadFromPaths,
    pickNewVideo,
    refresh,
    clear,
  };
};
