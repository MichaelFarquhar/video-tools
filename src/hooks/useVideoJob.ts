import { useCallback, useMemo, useRef, useState } from "react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useTranslation } from "react-i18next";
import { translateBackendError, translateProgress } from "../i18n/messages";
import type { ProgressUpdate } from "../lib/ffmpeg";

interface UseVideoJobOptions<TResult> {
  autoRevealOutput: boolean;
  getRevealPath?: (result: TResult) => string;
}

interface RunVideoJobOptions<TResult> {
  initialProgress: ProgressUpdate;
  task: (onProgress: (update: ProgressUpdate) => void) => Promise<TResult>;
  onSuccess?: (result: TResult) => void | Promise<void>;
}

/**
 * Manages async FFmpeg job execution state, progress translation, error handling,
 * and optional auto-reveal of the output file.
 */
export const useVideoJob = <TResult>({
  autoRevealOutput,
  getRevealPath,
}: UseVideoJobOptions<TResult>) => {
  const { t } = useTranslation();
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TResult | null>(null);

  const getRevealPathRef = useRef(getRevealPath);
  getRevealPathRef.current = getRevealPath;

  const clearResult = useCallback(() => {
    setResult(null);
  }, []);

  const reset = useCallback(() => {
    setError(null);
    setResult(null);
  }, []);

  const run = useCallback(
    async ({
      initialProgress,
      task,
      onSuccess,
    }: RunVideoJobOptions<TResult>): Promise<TResult | null> => {
      setError(null);
      setResult(null);
      setIsRunning(true);
      setProgress(initialProgress);

      try {
        const res = await task(setProgress);
        setResult(res);

        if (autoRevealOutput) {
          const revealPath =
            getRevealPathRef.current?.(res) ??
            (res as { outputPath?: string }).outputPath;
          if (revealPath) {
            void revealItemInDir(revealPath);
          }
        }

        await onSuccess?.(res);
        return res;
      } catch (err) {
        setError(translateBackendError(t, err));
        return null;
      } finally {
        setIsRunning(false);
        setProgress(null);
      }
    },
    [autoRevealOutput, t],
  );

  const progressText = useMemo(
    () => (progress ? translateProgress(t, progress) : null),
    [progress, t],
  );

  return {
    isRunning,
    progress,
    progressText,
    error,
    result,
    setError,
    clearResult,
    reset,
    run,
  };
};
