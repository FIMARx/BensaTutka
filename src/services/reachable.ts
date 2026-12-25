import { withTimeout } from '../engine/withTimeout';

/** Does our own server answer right now? HEAD, because the offline copy never answers that. */
export const isServerReachable = (): Promise<boolean> =>
  withTimeout(fetch('/', { method: 'HEAD', cache: 'no-store' }), 5000).then(
    (response) => response.ok,
    () => false
  );
