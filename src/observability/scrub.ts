/**
 * What may leave the phone in a Sentry event or breadcrumb (goodparts-3gt.3).
 *
 * The Roster keeps private notes about other people. No note text, transcript, roster name,
 * nickname or first name may reach Sentry in messages, breadcrumbs, extras, tags or attachments.
 * So this is an allowlist, not a denylist: an event is rebuilt from the few fields named here, and
 * everything else is dropped.
 * - Tags and extras: `error_class`, `code` and `stage` only, each value checked against its own set.
 * - Exceptions: the error class (from the allowlist, else `Error`), the typed model code as the
 *   value, and the stack frames' code locations. Never the error's message.
 * - Breadcrumbs: Roster's own (`roster`, allowlisted data only), Sentry's event markers (id only),
 *   and HTTP calls (a standard method, status and the URL's origin). Every other category is dropped.
 * - Never: the event message, `user`, `request`, `extra` outside the allowlist, frame variables or
 *   source lines, the device name.
 *
 * Native crashes are sent by the native SDK and never pass through here; the Sentry project's
 * server-side scrubbing covers those.
 */
import type { Breadcrumb, Event, Exception, StackFrame } from '@sentry/core';
import type { FailureCode } from '../../modules/foundation-models/src/types';

/** Where in the app an error happened. A new stage is added here before it is reported. */
export const ROSTER_STAGES = ['startup', 'availability', 'respond', 'nightly', 'purchases', 'notes', 'extraction', 'roster'] as const;
export type RosterStage = (typeof ROSTER_STAGES)[number];

/** Every code the Foundation Models module emits. A Record, so a new FailureCode fails typecheck here. */
const FAILURE_CODES: Record<FailureCode, true> = {
  entitlementMissing: true,
  quotaReached: true,
  rateLimited: true,
  contextSizeExceeded: true,
  guardrailViolation: true,
  refusal: true,
  timeout: true,
  networkFailure: true,
  serviceUnavailable: true,
  unsupportedLanguage: true,
  unsupportedGuide: true,
  unsupportedCapability: true,
  unsupportedTranscript: true,
  concurrentRequests: true,
  assetsUnavailable: true,
  invalidSchema: true,
  invalidOutput: true,
  cancelled: true,
  unknown: true,
};

/**
 * Error classes whose name may be sent. Anything else is sent as `Error`. `scrub.test.ts` fails when
 * an app class sets a `name` that is missing here.
 */
export const ERROR_CLASSES: ReadonlySet<string> = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'EvalError',
  'URIError',
  'AggregateError',
  'UnhandledRejection',
  'FoundationModelsError',
  'EntitlementMissingError',
  'QuotaReachedError',
  'RateLimitedError',
  'ContextSizeExceededError',
  'ContentBlockedError',
  'InvalidSchemaError',
  'NightlyTaskScheduleError',
  'SeedPackError',
  'EpisodeAnswerError',
  'NoExtractedWeekError',
  'EmptyCastError',
  'EpisodeSaveError',
  'LocalStoreProtectionError',
  'NoteTextError',
  'NoteMissingError',
  'StoreResetError',
  'NicknameError',
  'PersonMissingError',
  'PickKindError',
  'WeekTooLongError',
  'ExtractionStoppedError',
]);

const STAGES: ReadonlySet<string> = new Set(ROSTER_STAGES);
/** A Set lookup: no prototype keys, and no reliance on `Object.hasOwn` in the JS engine. */
const FAILURE_CODE_SET: ReadonlySet<string> = new Set(Object.keys(FAILURE_CODES));

export function isFailureCode(value: unknown): value is FailureCode {
  return typeof value === 'string' && FAILURE_CODE_SET.has(value);
}

type Scalar = string | number | boolean;

function isScalar(value: unknown): value is Scalar {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean';
}

/**
 * The named keys of `source` whose values are plain strings, numbers or booleans. An object or
 * array under an allowed key is dropped, so nothing nested can ride on a key this file trusts.
 */
function pickScalars(source: unknown, keys: readonly string[]): Record<string, Scalar> | undefined {
  if (typeof source !== 'object' || source === null) return undefined;
  const values = source as Record<string, unknown>;
  const kept: Record<string, Scalar> = {};
  for (const key of keys) {
    const value = values[key];
    if (isScalar(value)) kept[key] = value;
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
}

const HTTP_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'CONNECT', 'TRACE']);
const LEVELS: ReadonlySet<string> = new Set(['fatal', 'error', 'warning', 'log', 'info', 'debug']);
/** Breadcrumb types the kept categories use; any other value of the free-form field is dropped. */
const BREADCRUMB_TYPES: ReadonlySet<string> = new Set(['default', 'http', 'error', 'info', 'debug']);

function oneOf(value: unknown, allowed: ReadonlySet<string>): string | undefined {
  return typeof value === 'string' && allowed.has(value) ? value : undefined;
}

/** The allowlisted fields, each kept only when its value is one this file knows. */
function allowedFields(source: unknown): Record<string, string> | undefined {
  if (typeof source !== 'object' || source === null) return undefined;
  const values = source as Record<string, unknown>;
  const out: Record<string, string> = {};
  // A class outside the allowlist is sent as `Error`, as reportError does, so grouping stays even.
  if (typeof values.error_class === 'string') {
    out.error_class = ERROR_CLASSES.has(values.error_class) ? values.error_class : 'Error';
  }
  if (isFailureCode(values.code)) out.code = values.code;
  if (typeof values.stage === 'string' && STAGES.has(values.stage)) out.stage = values.stage;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** A Roster breadcrumb's data: its stage and, optionally, its code. Nothing else. */
function rosterCrumbData(source: unknown): Record<string, string> | undefined {
  const fields = allowedFields(source);
  if (fields === undefined) return undefined;
  const { stage, code } = fields;
  const kept = defined({ stage, code });
  return Object.keys(kept).length > 0 ? kept : undefined;
}

/**
 * A frame's code location only: no variables, no source lines, no `module` (often derived from a
 * file path). `filename` and `abs_path` are added in `scrubFrame`, inside `app:///` only.
 */
const FRAME_KEYS = ['function', 'lineno', 'colno', 'in_app', 'platform', 'instruction_addr'] as const;

/** A file path only inside the bundle's `app:///` scheme; a machine path can carry a username. */
function bundlePath(value: unknown): string | undefined {
  return typeof value === 'string' && value.startsWith('app:///') ? value : undefined;
}

function scrubFrame(frame: StackFrame): StackFrame {
  const kept: Record<string, unknown> = { ...pickScalars(frame, FRAME_KEYS) };
  kept.filename = bundlePath(frame.filename);
  kept.abs_path = bundlePath(frame.abs_path);
  return defined(kept) as StackFrame;
}

/**
 * Mechanism types the React Native, React and core SDKs set for this app's errors. Free text is
 * never trusted here: a well-formed identifier can still be a first name.
 */
const MECHANISM_TYPES: ReadonlySet<string> = new Set([
  'generic',
  'onerror',
  'onunhandledrejection',
  'chained',
  'instrument',
  'auto.core.linked_errors',
  'auto.function.react.error_boundary',
  'auto.function.react.error_handler',
]);

/** A mechanism always carries a known type (`generic` otherwise) and a boolean `handled` when known. */
function scrubMechanism(mechanism: NonNullable<Exception['mechanism']>): Exception['mechanism'] {
  const type = oneOf(mechanism.type, MECHANISM_TYPES) ?? 'generic';
  return typeof mechanism.handled === 'boolean' ? { type, handled: mechanism.handled } : { type };
}

function scrubException(exception: Exception, code: string | undefined): Exception {
  const type = exception.type !== undefined && ERROR_CLASSES.has(exception.type) ? exception.type : 'Error';
  const frames = exception.stacktrace?.frames;
  return {
    type,
    ...(code === undefined ? {} : { value: code }),
    ...(exception.mechanism ? { mechanism: scrubMechanism(exception.mechanism) } : {}),
    ...(Array.isArray(frames) ? { stacktrace: { frames: frames.map(scrubFrame) } } : {}),
  };
}

/** The device and OS facts that help triage; never the device's name, which is often a person's. */
function scrubContexts(contexts: Event['contexts']): Event['contexts'] {
  if (!contexts) return undefined;
  const pick = pickScalars;
  const out: Record<string, Record<string, unknown>> = {};
  const os = pick(contexts.os, ['name', 'version', 'build']);
  const device = pick(contexts.device, ['family', 'model', 'model_id', 'arch', 'simulator']);
  const app = pick(contexts.app, ['app_version', 'app_build', 'app_identifier']);
  if (os) out.os = os;
  if (device) out.device = device;
  if (app) out.app = app;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The SDK's own name, version and packages: what Sentry groups by SDK release. */
function scrubSdk(sdk: Event['sdk']): Event['sdk'] {
  const kept = pickScalars(sdk, ['name', 'version']);
  if (kept === undefined) return undefined;
  const packages = Array.isArray(sdk?.packages)
    ? sdk.packages.map((pkg) => pickScalars(pkg, ['name', 'version'])).filter((pkg) => pkg !== undefined)
    : [];
  return { ...kept, ...(packages.length > 0 ? { packages } : {}) } as Event['sdk'];
}

const DEBUG_IMAGE_KEYS = [
  'type',
  'debug_id',
  'code_id',
  'code_file',
  'debug_file',
  'image_addr',
  'image_size',
  'image_vmaddr',
  'arch',
  'uuid',
] as const;

/**
 * An image file: a bundle path as it is, any other path cut to its file name. A simulator or build
 * machine path can carry a username; symbolication matches images by `debug_id` and `uuid`.
 */
function imageFile(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = bundlePath(value) ?? value.slice(value.lastIndexOf('/') + 1);
  return name === '' ? undefined : name;
}

/** The identifiers symbolication needs for each image, and nothing else. */
function scrubDebugMeta(debugMeta: Event['debug_meta']): Event['debug_meta'] {
  const images = debugMeta?.images;
  if (!Array.isArray(images)) return undefined;
  const kept = images
    .map((image) => pickScalars(image, DEBUG_IMAGE_KEYS))
    .filter((image) => image !== undefined)
    .map((image) => defined({ ...image, code_file: imageFile(image.code_file), debug_file: imageFile(image.debug_file) }));
  return kept.length > 0 ? ({ images: kept } as unknown as Event['debug_meta']) : undefined;
}

/** A URL's origin only. Paths and queries can carry ids and filters; a string that is no URL is dropped. */
function originOf(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

/** A Sentry event id: 32 hex characters, or nothing. */
function eventId(value: unknown): string | undefined {
  return typeof value === 'string' && /^[0-9a-f]{32}$/i.test(value) ? value : undefined;
}

/** An object without its undefined values, so a rebuilt record carries only what it kept. */
function defined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/** One breadcrumb, rebuilt from what its category may carry, or null when it may carry nothing. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  const base = {
    category: breadcrumb.category,
    level: oneOf(breadcrumb.level, LEVELS) as Breadcrumb['level'],
    timestamp: typeof breadcrumb.timestamp === 'number' && Number.isFinite(breadcrumb.timestamp) ? breadcrumb.timestamp : undefined,
    type: oneOf(breadcrumb.type, BREADCRUMB_TYPES),
  };
  const data = breadcrumb.data ?? {};
  switch (breadcrumb.category) {
    case 'roster': {
      // A Roster breadcrumb is its stage and code; with neither it says nothing.
      const kept = rosterCrumbData(data);
      return kept === undefined ? null : defined({ ...base, data: kept });
    }
    case 'sentry.event':
    case 'sentry.transaction': {
      // The SDK sets the id at the top level and the event's description, which can quote an
      // error message, as `message`. Only the id is kept, and without one the marker says nothing.
      const id = eventId(breadcrumb.event_id ?? data.event_id);
      return id === undefined ? null : defined({ ...base, event_id: id });
    }
    case 'xhr':
    case 'fetch':
    case 'http': {
      const kept: Record<string, unknown> = {};
      const method = oneOf(data.method, HTTP_METHODS);
      if (method !== undefined) kept.method = method;
      if (Number.isInteger(data.status_code) && data.status_code >= 100 && data.status_code <= 599) {
        kept.status_code = data.status_code;
      }
      const origin = originOf(data.url);
      if (origin !== undefined) kept.url = origin;
      return Object.keys(kept).length === 0 ? null : defined({ ...base, data: kept });
    }
    default:
      return null;
  }
}

/** The event rebuilt from the allowlist. */
export function scrubEvent<E extends Event>(event: E): E {
  const tags = allowedFields(event.tags);
  const extra = allowedFields(event.extra);
  const code = tags?.code ?? extra?.code;
  const values = event.exception?.values;
  const top = pickScalars(event, ['timestamp', 'platform', 'release', 'dist', 'environment']) ?? {};
  const scrubbed: Event = {
    event_id: eventId(event.event_id),
    ...top,
    level: oneOf(event.level, LEVELS) as Event['level'],
    sdk: scrubSdk(event.sdk),
    debug_meta: scrubDebugMeta(event.debug_meta),
    contexts: scrubContexts(event.contexts),
    ...(tags ? { tags } : {}),
    ...(extra ? { extra } : {}),
    ...(values ? { exception: { values: values.map((value) => scrubException(value, code)) } } : {}),
    ...(event.breadcrumbs
      ? { breadcrumbs: event.breadcrumbs.map(scrubBreadcrumb).filter((crumb): crumb is Breadcrumb => crumb !== null) }
      : {}),
  };
  return defined(scrubbed) as E;
}

/**
 * `beforeSend`. The SDK does not catch a throw from this hook, so it cannot throw: an event that
 * cannot be scrubbed is dropped rather than sent as it is.
 */
export function scrubEventSafely<E extends Event>(event: E): E | null {
  try {
    return scrubEvent(event);
  } catch {
    return null;
  }
}

/** `beforeBreadcrumb`, which cannot throw either: a breadcrumb that cannot be scrubbed is dropped. */
export function scrubBreadcrumbSafely(breadcrumb: Breadcrumb): Breadcrumb | null {
  try {
    return scrubBreadcrumb(breadcrumb);
  } catch {
    return null;
  }
}
