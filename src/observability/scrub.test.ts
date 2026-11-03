import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Breadcrumb, Event, Exception } from '@sentry/core';
import { describe, expect, it } from 'vitest';
import { ERROR_CLASSES, scrubBreadcrumb, scrubBreadcrumbSafely, scrubEvent, scrubEventSafely } from './scrub';

// goodparts-3gt.3: nothing a person wrote about someone may reach Sentry. Synthetic content only.
const NOTE = 'Synthetic note: Wren Halloway forgot the ferry tickets again';
const NAME = 'Wren Halloway';
const NICKNAME = 'Captain Ferry';
const FIRST_NAME = 'Wren';
const SECRETS = [NOTE, NAME, NICKNAME, FIRST_NAME];

/** An event that carries the synthetic content everywhere an SDK or a careless call could put it. */
function contentEvent(): Event {
  return {
    event_id: 'a1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4',
    timestamp: 1_790_000_000,
    level: 'error',
    platform: 'javascript',
    release: 'roster@1.0.0+1',
    environment: 'production',
    message: `Failed for ${NAME}`,
    logentry: { message: NOTE },
    tags: { code: 'refusal', stage: 'respond', nickname: NICKNAME, error_class: 'ContentBlockedError' },
    extra: { note: NOTE, stage: 'not-a-stage', code: NICKNAME, roster: [{ name: NAME, nickname: NICKNAME }] },
    user: { id: 'u1', username: FIRST_NAME },
    request: { url: `https://example.test/notes?name=${FIRST_NAME}`, data: NOTE },
    fingerprint: [NICKNAME],
    sdk: { name: 'sentry.javascript.react-native', version: '7.11.0', note: NOTE, packages: [{ name: 'npm:@sentry/react-native', version: '7.11.0', nickname: NICKNAME } as never] } as never,
    debug_meta: { images: [{ type: 'sourcemap', debug_id: 'd1', code_file: 'app:///main.jsbundle', note: NOTE }], note: NOTE } as never,
    contexts: {
      device: { name: `${FIRST_NAME}'s iPhone`, model: 'iPhone19,1', family: 'iPhone', model_id: { note: NOTE } as never },
      os: { name: 'iOS', version: '27.1' },
      culture: { locale: NOTE },
    },
    exception: {
      values: [
        {
          type: 'ContentBlockedError',
          value: `The model declined: ${NOTE}`,
          mechanism: { type: 'generic', handled: true, data: { note: NOTE } },
          stacktrace: {
            frames: [
              {
                filename: 'app:///index.bundle',
                function: 'makeEpisode',
                lineno: 10,
                colno: 4,
                in_app: true,
                vars: { nickname: NICKNAME },
                context_line: `const name = '${NAME}'`,
                pre_context: [NOTE],
              },
            ],
          },
        },
        { type: `Error for ${NICKNAME}`, value: NOTE },
      ],
    },
    breadcrumbs: [
      { category: 'console', message: NOTE, timestamp: 1 },
      { category: 'ui.click', message: `Button ${NICKNAME}`, timestamp: 2 },
      { category: 'roster', type: NOTE, message: NOTE, data: { stage: 'respond', code: 'timeout', nickname: NICKNAME }, timestamp: 3 },
      // As the SDK's breadcrumbs integration records a sent event: id at the top level, the
      // event's description (here a message quoting the note) as the breadcrumb's message.
      { category: 'sentry.event', event_id: 'e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1', level: 'error', message: NOTE, data: { note: NOTE }, timestamp: 4 },
      {
        category: 'fetch',
        type: 'http',
        message: NOTE,
        data: { method: 'POST', status_code: 500, url: `https://api.example.test/v1/notes?first=${FIRST_NAME}#${NICKNAME}`, body: NOTE },
        timestamp: 5,
      },
    ],
  };
}

describe('scrubEvent', () => {
  it('lets no synthetic note, name, nickname or first name survive', () => {
    const out = JSON.stringify(scrubEvent(contentEvent()));
    for (const secret of SECRETS) expect(out).not.toContain(secret);
  });

  it('keeps the error class, the model code and the stage, and the frames’ code locations', () => {
    const out = scrubEvent(contentEvent());
    expect(out.tags).toEqual({ code: 'refusal', stage: 'respond', error_class: 'ContentBlockedError' });
    expect(out.extra).toBeUndefined();
    expect(out.exception?.values).toEqual([
      {
        type: 'ContentBlockedError',
        value: 'refusal',
        mechanism: { type: 'generic', handled: true },
        stacktrace: {
          frames: [{ filename: 'app:///index.bundle', function: 'makeEpisode', lineno: 10, colno: 4, in_app: true }],
        },
      },
      { type: 'Error', value: 'refusal' },
    ]);
    expect(out.contexts).toEqual({ device: { model: 'iPhone19,1', family: 'iPhone' }, os: { name: 'iOS', version: '27.1' } });
    expect(out.sdk).toEqual({
      name: 'sentry.javascript.react-native',
      version: '7.11.0',
      packages: [{ name: 'npm:@sentry/react-native', version: '7.11.0' }],
    });
    expect(out.debug_meta).toEqual({ images: [{ type: 'sourcemap', debug_id: 'd1', code_file: 'app:///main.jsbundle' }] });
    expect(out).toMatchObject({ event_id: 'a1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4', level: 'error', release: 'roster@1.0.0+1', environment: 'production' });
    for (const key of ['message', 'logentry', 'user', 'request', 'fingerprint']) expect(out).not.toHaveProperty(key);
  });

  it('keeps only the breadcrumbs it knows, each cut to its allowlist', () => {
    expect(scrubEvent(contentEvent()).breadcrumbs).toEqual([
      { category: 'roster', timestamp: 3, data: { stage: 'respond', code: 'timeout' } },
      { category: 'sentry.event', level: 'error', timestamp: 4, event_id: 'e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1' },
      { category: 'fetch', type: 'http', timestamp: 5, data: { method: 'POST', status_code: 500, url: 'https://api.example.test' } },
    ]);
  });

  it('sends an error without a code with no value, and an empty event as next to nothing', () => {
    const out = scrubEvent({ exception: { values: [{ type: 'TypeError', value: `x of ${NAME}` }] } });
    expect(out).toEqual({ exception: { values: [{ type: 'TypeError' }] } });
    expect(scrubEvent({ contexts: { device: { name: NAME } }, tags: { nickname: NICKNAME } })).toEqual({});
    expect(scrubEvent({ release: { note: NOTE } as never, sdk: { note: NOTE } as never, debug_meta: { images: 'x' } as never })).toEqual({});
  });

  it('sends an error class outside the allowlist as Error, and nothing else of it', () => {
    expect(scrubEvent({ tags: { error_class: `${FIRST_NAME}Error` } })).toEqual({ tags: { error_class: 'Error' } });
  });

  it('keeps a debug image’s bundle path, and only the file name of any other path', () => {
    const images = scrubEvent({
      debug_meta: {
        images: [
          { type: 'macho', debug_id: 'd2', code_file: '/Users/wren/Library/Developer/CoreSimulator/Roster.app/Roster', debug_file: '/Users/wren/Roster.dSYM' },
          { type: 'sourcemap', debug_id: 'd1', code_file: 'app:///main.jsbundle' },
        ],
      } as Event['debug_meta'],
    }).debug_meta?.images;
    expect(images).toEqual([
      { type: 'macho', debug_id: 'd2', code_file: 'Roster', debug_file: 'Roster.dSYM' },
      { type: 'sourcemap', debug_id: 'd1', code_file: 'app:///main.jsbundle' },
    ]);
  });

  it('keeps an event id only in Sentry’s 32-hex form', () => {
    expect(scrubEvent({ event_id: NAME })).toEqual({});
    expect(scrubEvent({ event_id: 'F'.repeat(32) })).toEqual({ event_id: 'F'.repeat(32) });
  });

  it('keeps frame paths only in the bundle’s app:/// scheme', () => {
    const frames = scrubEvent({
      exception: {
        values: [
          {
            type: 'Error',
            stacktrace: {
              frames: [
                { filename: '/Users/wren/dev/roster/App.tsx', abs_path: '/Users/wren/dev/roster/App.tsx', module: 'Users.wren.dev.roster.App', lineno: 3 },
                { filename: 'app:///main.jsbundle', abs_path: 'app:///main.jsbundle', lineno: 9 },
              ],
            },
          },
        ],
      },
    }).exception?.values?.[0]?.stacktrace?.frames;
    expect(frames).toEqual([{ lineno: 3 }, { filename: 'app:///main.jsbundle', abs_path: 'app:///main.jsbundle', lineno: 9 }]);
  });

  it('drops an event it cannot scrub rather than send it whole', () => {
    const hostile = {
      get exception(): never {
        throw new Error(NOTE);
      },
    } as unknown as Event;
    expect(scrubEventSafely(hostile)).toBeNull();
    expect(JSON.stringify(scrubEventSafely(contentEvent()))).not.toContain(NAME);
  });
});

describe('exception mechanism', () => {
  it('always carries a string type, and handled only when it is a boolean', () => {
    const values = (mechanism: unknown) =>
      scrubEvent({ exception: { values: [{ type: 'Error', mechanism } as unknown as Exception] } }).exception?.values?.[0]?.mechanism;
    expect(values({ handled: true })).toEqual({ type: 'generic', handled: true });
    expect(values({ type: NOTE, handled: 'yes' })).toEqual({ type: 'generic' });
    expect(values({ type: 'onunhandledrejection', handled: false })).toEqual({ type: 'onunhandledrejection', handled: false });
    // A well-formed identifier is not enough: a first name is one.
    expect(values({ type: FIRST_NAME, handled: true })).toEqual({ type: 'generic', handled: true });
    expect(values({ type: 'auto.function.react.error_boundary' })).toEqual({ type: 'auto.function.react.error_boundary' });
  });
});

describe('scrubBreadcrumb', () => {
  it('keeps only a real HTTP status code', () => {
    for (const status_code of [Number.NaN, Number.POSITIVE_INFINITY, 42, 200.5, 700]) {
      expect(scrubBreadcrumb({ category: 'xhr', data: { status_code } })).toBeNull();
    }
    expect(scrubBreadcrumb({ category: 'xhr', data: { status_code: 404 } })).toEqual({ category: 'xhr', data: { status_code: 404 } });
  });

  it('keeps only a standard HTTP method, never an uppercase name', () => {
    expect(scrubBreadcrumb({ category: 'fetch', data: { method: FIRST_NAME.toUpperCase() } })).toBeNull();
    expect(scrubBreadcrumb({ category: 'xhr', data: { method: 'PATCH' } })).toEqual({ category: 'xhr', data: { method: 'PATCH' } });
  });

  it('keeps a breadcrumb’s type and level only when they are known values', () => {
    expect(scrubBreadcrumb({ category: 'roster', type: NOTE, level: NOTE as never, data: { stage: 'nightly' } })).toEqual({
      category: 'roster',
      data: { stage: 'nightly' },
    });
    expect(scrubBreadcrumb({ category: 'fetch', type: 'http', level: 'error', data: { method: NAME, status_code: 503 } })).toEqual({
      category: 'fetch',
      type: 'http',
      level: 'error',
      data: { status_code: 503 },
    });
  });

  it('rebuilds a breadcrumb with only the keys it kept, never an undefined one', () => {
    const crumb = scrubBreadcrumb({ category: 'roster', data: { stage: 'nightly' } });
    expect(Object.keys(crumb ?? {})).toEqual(['category', 'data']);
  });

  it('drops a category it does not know, and a URL that does not parse', () => {
    expect(scrubBreadcrumb({ category: 'navigation', data: { to: `/people/${NAME}` } })).toBeNull();
    expect(scrubBreadcrumb({ message: NOTE })).toBeNull();
    expect(scrubBreadcrumb({ category: 'xhr', data: { url: NOTE, method: 7 } })).toBeNull();
    expect(scrubBreadcrumb({ category: 'roster', data: { nickname: NICKNAME } })).toBeNull();
    expect(scrubBreadcrumb({ category: 'roster' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'roster', data: { error_class: 'TypeError' } })).toBeNull();
    expect(scrubBreadcrumb({ category: 'roster', data: { error_class: 'TypeError', stage: 'nightly' } })).toEqual({ category: 'roster', data: { stage: 'nightly' } });
    expect(scrubBreadcrumb({ category: 'sentry.transaction', event_id: 3 } as unknown as Breadcrumb)).toBeNull();
    expect(scrubBreadcrumb({ category: 'sentry.event', event_id: NAME, message: NOTE })).toBeNull();
    expect(scrubBreadcrumb({ category: 'sentry.event', data: { event_id: 'e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2' } })).toEqual({ category: 'sentry.event', event_id: 'e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2' });
  });

  it('drops a breadcrumb it cannot scrub', () => {
    const hostile = {
      category: 'roster',
      get data(): never {
        throw new Error(NOTE);
      },
    } as unknown as Breadcrumb;
    expect(scrubBreadcrumbSafely(hostile)).toBeNull();
    expect(scrubBreadcrumbSafely({ category: 'roster', data: { stage: 'nightly' } })).toEqual({ category: 'roster', data: { stage: 'nightly' } });
  });
});

describe('ERROR_CLASSES', () => {
  /** Every non-test .ts/.tsx file under a directory, recursively. */
  function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(path);
      return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
  }

  it('lists every error class name the app sets, so none is sent as a bare Error by mistake', () => {
    // As configure.test.ts does: vitest runs from the package root, and under jsdom
    // `import.meta.url` is not a file URL.
    const root = resolve(process.cwd());
    const names = [...sources(join(root, 'src')), ...sources(join(root, 'modules'))].flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/this\.name = '([A-Za-z]+Error)'/g)].map((match) => match[1]),
    );
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !ERROR_CLASSES.has(name))).toEqual([]);
  });
});
