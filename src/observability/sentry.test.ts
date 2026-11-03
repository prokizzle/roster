import type { ErrorEvent, Integration } from '@sentry/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentBlockedError, FoundationModelsError, QuotaReachedError } from '../../modules/foundation-models/src/errors';

// goodparts-3gt.3. @sentry/react-native pulls in native modules that do not resolve under jsdom.
const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  captureException: vi.fn(),
  addBreadcrumb: vi.fn(),
  breadcrumbsIntegration: vi.fn((options: object) => ({ name: 'Breadcrumbs', options })),
}));
vi.mock('@sentry/react-native', () => sentry);

const { addStageBreadcrumb, buildSentryIntegrations, initSentry, reportError, resetSentryForTests, sentryOptions } = await import('./sentry');

const NOTE = 'Synthetic note: Wren Halloway forgot the ferry tickets again';

beforeEach(() => {
  vi.clearAllMocks();
  resetSentryForTests();
});

describe('initSentry', () => {
  it('stays off without a DSN, or with a blank one', () => {
    expect(initSentry(undefined)).toBe(false);
    expect(initSentry('   ')).toBe(false);
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it('starts with the trimmed DSN', () => {
    expect(initSentry(' https://public@o1.ingest.example.test/2 ')).toBe(true);
    expect(sentry.init).toHaveBeenCalledWith(expect.objectContaining({ dsn: 'https://public@o1.ingest.example.test/2' }));
  });

  it('initialises once, however often it is called', () => {
    expect(initSentry('https://public@o1.ingest.example.test/2')).toBe(true);
    expect(initSentry('https://public@o1.ingest.example.test/2')).toBe(true);
    expect(sentry.init).toHaveBeenCalledTimes(1);
  });

  it('stays initialised when the module is evaluated again, as Fast Refresh does', async () => {
    expect(initSentry('https://public@o1.ingest.example.test/2')).toBe(true);
    vi.resetModules();
    const reloaded = await import('./sentry');
    expect(reloaded.initSentry('https://public@o1.ingest.example.test/2')).toBe(true);
    expect(sentry.init).toHaveBeenCalledTimes(1);
  });

  it('stays off, without throwing, when the SDK fails to start', () => {
    sentry.init.mockImplementationOnce(() => {
      throw new Error('bad dsn');
    });
    expect(initSentry('not a dsn')).toBe(false);
    expect(initSentry('https://public@o1.ingest.example.test/2')).toBe(true);
    expect(sentry.init).toHaveBeenCalledTimes(2);
  });

  it('reads EXPO_PUBLIC_SENTRY_DSN by default', () => {
    vi.stubEnv('EXPO_PUBLIC_SENTRY_DSN', '');
    expect(initSentry()).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe('sentryOptions', () => {
  const options = sentryOptions('https://public@o1.ingest.example.test/2');

  it('refuses replay, screenshots, the view hierarchy, default PII, logs and tracing', () => {
    expect(options).toMatchObject({
      sendDefaultPii: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      enableLogs: false,
      enableAutoPerformanceTracing: false,
      enableUserInteractionTracing: false,
    });
    // The SDK starts a feature whenever its rate is a number, 0 included.
    for (const key of ['tracesSampleRate', 'replaysSessionSampleRate', 'replaysOnErrorSampleRate', 'profilesSampleRate']) {
      expect(options).not.toHaveProperty(key);
    }
  });

  it('scrubs every event and breadcrumb, and drops transactions', () => {
    const event = options.beforeSend?.({ message: NOTE, exception: { values: [{ type: 'Error', value: NOTE }] } } as ErrorEvent, {});
    expect(JSON.stringify(event)).not.toContain('Wren');
    expect(options.beforeBreadcrumb?.({ category: 'console', message: NOTE })).toBeNull();
    expect(options.beforeSendTransaction?.({ type: 'transaction' } as never, {})).toBeNull();
  });

  it('replaces the default breadcrumbs without console capture, and drops replay', () => {
    const defaults = [{ name: 'Breadcrumbs' }, { name: 'MobileReplay' }, { name: 'ReactNativeErrorHandlers' }] as Integration[];
    const integrations = buildSentryIntegrations(defaults);
    expect(integrations.map((i) => i.name)).toEqual(['ReactNativeErrorHandlers', 'Breadcrumbs']);
    expect(sentry.breadcrumbsIntegration).toHaveBeenCalledWith({ console: false, xhr: true, fetch: true, sentry: true, dom: false });
    const viaOptions = (options.integrations as (d: Integration[]) => Integration[])(defaults);
    expect(viaOptions.map((i) => i.name)).not.toContain('MobileReplay');
  });
});

describe('reportError', () => {
  it('captures a typed model error with its class, code and stage', () => {
    const error = new QuotaReachedError(NOTE, null);
    reportError(error, 'respond');
    expect(sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { stage: 'respond', error_class: 'QuotaReachedError', code: 'quotaReached' },
    });
  });

  it('captures the codes of every model error class, base class included', () => {
    reportError(new ContentBlockedError('guardrailViolation', NOTE), 'respond');
    reportError(new FoundationModelsError('timeout', NOTE), 'nightly');
    expect(sentry.captureException.mock.calls.map(([, ctx]) => ctx.tags)).toEqual([
      { stage: 'respond', error_class: 'ContentBlockedError', code: 'guardrailViolation' },
      { stage: 'nightly', error_class: 'FoundationModelsError', code: 'timeout' },
    ]);
  });

  it('sends an unknown class as Error, and a non-Error with no code', () => {
    const custom = new Error(NOTE);
    custom.name = 'WrenError';
    reportError(custom, 'startup');
    reportError(NOTE, 'purchases');
    expect(sentry.captureException.mock.calls.map(([, ctx]) => ctx.tags)).toEqual([
      { stage: 'startup', error_class: 'Error' },
      { stage: 'purchases', error_class: 'Error' },
    ]);
  });

  it('never throws when Sentry does', () => {
    sentry.captureException.mockImplementationOnce(() => {
      throw new Error('sdk');
    });
    expect(() => reportError(new Error('x'), 'startup')).not.toThrow();
  });
});

describe('addStageBreadcrumb', () => {
  it('adds a roster breadcrumb with the stage and an optional code, no message', () => {
    addStageBreadcrumb('nightly');
    addStageBreadcrumb('respond', 'timeout');
    expect(sentry.addBreadcrumb.mock.calls.map(([crumb]) => crumb)).toEqual([
      { category: 'roster', level: 'info', data: { stage: 'nightly' } },
      { category: 'roster', level: 'info', data: { stage: 'respond', code: 'timeout' } },
    ]);
  });

  it('never throws when Sentry does', () => {
    sentry.addBreadcrumb.mockImplementationOnce(() => {
      throw new Error('sdk');
    });
    expect(() => addStageBreadcrumb('startup')).not.toThrow();
  });
});
