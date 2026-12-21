import {
  type DependencyList,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

interface UseCancellableAsyncOptions<T> {
  enabled: boolean;
  debounceMs?: number;
  keepPreviousOnError?: boolean;
  fetcher: () => Promise<T>;
  onError?: (err: unknown) => void;
}

/**
 * Runs an async fetcher when `enabled` or `deps` change, cancelling stale results
 * on cleanup and supporting optional debouncing.
 */
export const useCancellableAsync = <T>(
  {
    enabled,
    debounceMs = 0,
    keepPreviousOnError = false,
    fetcher,
    onError,
  }: UseCancellableAsyncOptions<T>,
  deps: DependencyList,
) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const reset = useCallback(() => {
    setData(null);
    setError(null);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setData(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    const run = async () => {
      try {
        const next = await fetcherRef.current();
        if (!cancelled) {
          setData(next);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          if (!keepPreviousOnError) {
            setData(null);
          }
          setError(err);
          onErrorRef.current?.(err);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    if (debounceMs > 0) {
      const timer = window.setTimeout(() => void run(), debounceMs);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    void run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, debounceMs, keepPreviousOnError, ...deps]);

  return { data, error, isLoading, reset };
};
