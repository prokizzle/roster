import type { RespondRequest, RespondResult } from '../../../modules/foundation-models/src/types';
import type { Respond } from '../path';

/** A `respond` for tests that records every request; `vi.fn` cannot type the generic. */
export function recordingRespond(impl: (request: RespondRequest) => Promise<RespondResult<unknown>>): { respond: Respond; calls: RespondRequest[] } {
  const calls: RespondRequest[] = [];
  const respond: Respond = async <T>(request: RespondRequest): Promise<RespondResult<T>> => {
    calls.push(request);
    return (await impl(request)) as RespondResult<T>;
  };
  return { respond, calls };
}
