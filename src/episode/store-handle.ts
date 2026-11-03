/**
 * One opened value for the app's life, shared by every caller, except a rejected open: that
 * promise is dropped, so "Try again" opens again instead of replaying the first failure.
 */
export function memoOpen<T>(open: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= open().catch((error: unknown) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
}
