import { progress } from '@clack/prompts';

import { formatBytes } from './bytes';

export interface ProgressHandle {
  advance: (step: number) => void;
  stop: (message?: string) => void;
  error: (message?: string) => void;
}

export function createRenderThrottle(intervalMs: number, now: () => number = Date.now): () => boolean {
  let lastRender = Number.NEGATIVE_INFINITY;
  return () => {
    const current = now();
    if (current - lastRender < intervalMs) {
      return false;
    }
    lastRender = current;
    return true;
  };
}

export function createProgress(total: number, label: string): ProgressHandle | undefined {
  if (process.stdout.isTTY !== true || !Number.isFinite(total) || total <= 0) {
    return undefined;
  }

  const bar = progress({ max: total, size: 30 });
  let loaded = 0;
  const render = () => {
    const totalText = formatBytes(total);
    const loadedText = formatBytes(loaded);
    const percent = Math.round((loaded / total) * 100);
    return `${label} ${loadedText}/${totalText} ${percent}%`;
  };

  const shouldRender = createRenderThrottle(100);
  bar.start(render());
  return {
    advance(step: number) {
      loaded = Math.min(total, loaded + step);
      if (shouldRender()) {
        bar.advance(step, render());
      }
    },
    stop(message?: string) {
      bar.stop(message ?? render());
    },
    error(message?: string) {
      bar.error(message ?? render());
    },
  };
}
