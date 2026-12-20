import { progress } from '@clack/prompts';
import bytes from 'bytes';

export interface ProgressHandle {
  advance: (step: number) => void;
  stop: (message?: string) => void;
  error: (message?: string) => void;
}

export function createProgress(total: number, label: string): ProgressHandle | undefined {
  if (process.stdout.isTTY !== true || !Number.isFinite(total) || total <= 0) {
    return undefined;
  }

  const bar = progress({ max: total, size: 30 });
  let loaded = 0;
  const render = () => {
    const totalText = bytes(total) ?? String(total);
    const loadedText = bytes(loaded) ?? String(loaded);
    const percent = Math.round((loaded / total) * 100);
    return `${label} ${loadedText}/${totalText} ${percent}%`;
  };

  bar.start(render());
  return {
    advance(step: number) {
      loaded = Math.min(total, loaded + step);
      bar.advance(step, render());
    },
    stop(message?: string) {
      bar.stop(message ?? render());
    },
    error(message?: string) {
      bar.error(message ?? render());
    },
  };
}
