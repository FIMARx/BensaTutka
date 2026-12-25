export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`No answer in ${ms} ms`);
    this.name = 'TimeoutError';
  }
}

/** Rejects with TimeoutError when the promise has not settled in time: some requests hang without failing. */
export function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}
