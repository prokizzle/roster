/**
 * Sentry for The Roster (goodparts-3gt.3): error monitoring only, project roster-ios.
 *
 * Off unless the build carries EXPO_PUBLIC_SENTRY_DSN (EAS env, roster project only). Every event
 * and breadcrumb is rebuilt by the allowlist in ./scrub.ts. Refused outright: session replay,
 * screenshots, the view hierarchy, default PII, console breadcrumbs, tracing, profiling and logs.
 */
import * as Sentry from '@sentry/react-native';
import type { Integration } from '@sentry/core';
import { FoundationModelsError } from '../../modules/foundation-models/src/errors';
import type { FailureCode } from '../../modules/foundation-models/src/types';
import { ERROR_CLASSES, type RosterStage, scrubBreadcrumbSafely, scrubEventSafely } from './scrub';

/**
 * Default integrations replaced or refused. `Breadcrumbs` comes back below with console capture
 * off. `MobileReplay` is refused: the SDK adds it whenever a replay rate is a number, 0 included,
 * so the rates are left out and the integration filtered as well.
 */
const REMOVED_DEFAULT_INTEGRATIONS: ReadonlySet<string> = new Set(['Breadcrumbs', 'MobileReplay']);

export function buildSentryIntegrations(defaults: Integration[]): Integration[] {
  const kept = defaults.filter((integration) => !REMOVED_DEFAULT_INTEGRATIONS.has(integration.name));
  return [...kept, Sentry.breadcrumbsIntegration({ console: false, xhr: true, fetch: true, sentry: true, dom: false })];
}

/**
 * The init options. No sample rate for traces, replay or profiles is set: the SDK starts each
 * feature whenever its rate is a number, 0 included.
 */
export function sentryOptions(dsn: string): Sentry.ReactNativeOptions {
  return {
    dsn,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    attachStacktrace: true,
    enableLogs: false,
    enableAutoPerformanceTracing: false,
    enableUserInteractionTracing: false,
    integrations: (defaults) => buildSentryIntegrations(defaults),
    beforeBreadcrumb: (breadcrumb) => scrubBreadcrumbSafely(breadcrumb),
    beforeSend: (event) => scrubEventSafely(event),
    // No tracing, so none should come; any that does is dropped.
    beforeSendTransaction: () => null,
  };
}

/**
 * The once-only guard lives on `globalThis`, not in this module: Fast Refresh re-evaluates the
 * module, which would reset a module-level flag and start the SDK a second time.
 */
const STARTED = Symbol.for('roster.sentry.started');
type SentryGlobal = typeof globalThis & { [STARTED]?: true };

/**
 * Starts Sentry once when the build has a DSN; returns whether it is running. A second call (Fast
 * Refresh re-running App.tsx, another entry point) does nothing.
 */
export function initSentry(dsn: string | undefined = process.env.EXPO_PUBLIC_SENTRY_DSN): boolean {
  const global = globalThis as SentryGlobal;
  if (global[STARTED]) return true;
  const trimmed = dsn?.trim();
  if (!trimmed) return false;
  try {
    Sentry.init(sentryOptions(trimmed));
  } catch {
    // A malformed DSN or a native init failure leaves the app running without Sentry.
    return false;
  }
  global[STARTED] = true;
  return true;
}

/** Tests only: forget a previous init. */
export function resetSentryForTests(): void {
  delete (globalThis as SentryGlobal)[STARTED];
}

/**
 * Reports a caught error with its class, the model's typed code when it has one, and the stage.
 * The scrubber sends the code in place of the message. Never throws: reporting must not break the
 * flow that caught the error.
 */
export function reportError(error: unknown, stage: RosterStage): void {
  try {
    const name = error instanceof Error ? error.name : 'Error';
    const tags: Record<string, string> = { stage, error_class: ERROR_CLASSES.has(name) ? name : 'Error' };
    if (error instanceof FoundationModelsError) tags.code = error.code;
    Sentry.captureException(error, { tags });
  } catch {
    // Telemetry must not interrupt the app.
  }
}

/** A Roster breadcrumb: the stage, and a code when there is one. No message. */
export function addStageBreadcrumb(stage: RosterStage, code?: FailureCode): void {
  try {
    Sentry.addBreadcrumb({ category: 'roster', level: 'info', data: code === undefined ? { stage } : { stage, code } });
  } catch {
    // Telemetry must not interrupt the app.
  }
}
