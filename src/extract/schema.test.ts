import { describe, expect, it } from 'vitest';
import {
  DETECTION_SCHEMA,
  ENRICHMENT_SCHEMA,
  MAX_TRAITS,
  parseDetection,
  parseEnrichment,
  parseResolution,
  RESOLUTION_SCHEMA,
} from './schema';

const person = (over: Record<string, unknown> = {}) => ({
  name: 'Theo',
  kind: 'person',
  kindConfidence: 0.6,
  relationship: 'gym buddy',
  relationshipConfidence: 0.7,
  valence: 0.5,
  context: 'spotted me',
  triggeredParts: [],
  ...over,
});

describe('DETECTION_SCHEMA', () => {
  it('uses only the keywords the native schema builder accepts', () => {
    const seen = new Set<string>();
    const walk = (node: unknown) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) {
          seen.add(k);
          if (k !== 'properties' && k !== 'required' && k !== 'enum') walk(v);
          else if (k === 'properties') Object.values(v as object).forEach(walk);
        }
      }
    };
    walk(DETECTION_SCHEMA);
    walk(ENRICHMENT_SCHEMA);
    walk(RESOLUTION_SCHEMA);
    const allowed = ['type', 'properties', 'required', 'description', 'additionalProperties', 'enum', 'items', 'minItems', 'maxItems'];
    for (const k of seen) expect(allowed, `keyword ${k}`).toContain(k);
  });

  it('fixes the kind enum and makes every field required', () => {
    const item = DETECTION_SCHEMA.properties.persons.items;
    expect(item.properties.kind.enum).toEqual(['person', 'pet', 'place', 'situation']);
    expect(item.required).toEqual(Object.keys(item.properties));
  });
});

describe('parseDetection', () => {
  it('clamps valence into -1..1 and confidences into 0..1', () => {
    const [p] = parseDetection({ persons: [person({ valence: 3, kindConfidence: 1.4, relationshipConfidence: -2 })] });
    expect(p.valence).toBe(1);
    expect(p.kindConfidence).toBe(1);
    expect(p.relationshipConfidence).toBe(0);
    expect(parseDetection({ persons: [person({ valence: -7 })] })[0].valence).toBe(-1);
  });

  it('reads a missing or non-numeric valence as null', () => {
    expect(parseDetection({ persons: [person({ valence: null })] })[0].valence).toBeNull();
    expect(parseDetection({ persons: [person({ valence: 'warm' })] })[0].valence).toBeNull();
  });

  it('falls back to person for an unknown kind and drops nameless rows', () => {
    const out = parseDetection({ persons: [person({ kind: 'Robot' }), person({ name: '  ' })] });
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe('person');
  });

  it('returns nothing for a malformed payload', () => {
    expect(parseDetection(null)).toEqual([]);
    expect(parseDetection({ persons: 'x' })).toEqual([]);
  });
});

describe('parseResolution', () => {
  const known = ['Devon from the cafe on Fourth', 'Mom'];

  it('accepts only a listed name, verbatim', () => {
    expect(parseResolution({ knownAs: 'Mom' }, known)).toBe('Mom');
    expect(parseResolution({ knownAs: '  Mom ' }, known)).toBe('Mom');
    expect(parseResolution({ knownAs: 'mom' }, known)).toBeNull();
    expect(parseResolution({ knownAs: 'Devon' }, known)).toBeNull();
  });

  it('reads empty, missing or malformed as no answer', () => {
    expect(parseResolution({ knownAs: '' }, known)).toBeNull();
    expect(parseResolution({}, known)).toBeNull();
    expect(parseResolution('Mom', known)).toBeNull();
  });
});

describe('parseEnrichment', () => {
  const standings = ['Sunday wrap. Standings this week: the architect, then gym guy.'];
  const row = (over: Record<string, unknown> = {}) => ({
    label: 'Priya',
    rosterKind: 'friend',
    firstName: 'Priya',
    nicknames: ['Spreadsheet Queen', 'The Planner'],
    traits: ['loyal', 'blunt'],
    ...over,
  });

  it('drops a nickname that is the first name', () => {
    const [p] = parseEnrichment({ people: [row({ nicknames: ['Priya', 'priya', 'The Planner'] })] }, standings);
    expect(p.nicknames).toEqual(['The Planner']);
  });

  it('drops a nickname that carries a name from the label or first name (goodparts-a81z)', () => {
    const [p] = parseEnrichment(
      { people: [row({ label: 'Zorvath from the gym', firstName: 'Priya Ann', nicknames: ['Zorvath', "Zorvath's Spotter", 'Ann Arbor', 'The Planner'] })] },
      standings,
    );
    expect(p.nicknames).toEqual(['The Planner']);
  });

  it('keeps a well-formed row', () => {
    const [p] = parseEnrichment({ people: [row()] }, standings);
    expect(p).toEqual({
      label: 'Priya',
      rosterKind: 'friend',
      firstName: 'Priya',
      nicknames: ['Spreadsheet Queen', 'The Planner'],
      traits: ['loyal', 'blunt'],
    });
  });

  it('normalises an unknown kind to other and an empty first name to null', () => {
    const [p] = parseEnrichment({ people: [row({ rosterKind: 'Lover', firstName: '  ' })] }, standings);
    expect(p.rosterKind).toBe('other');
    expect(p.firstName).toBeNull();
  });

  it('never keeps a trait copied from a standings line, and caps traits', () => {
    const [p] = parseEnrichment(
      { people: [row({ traits: ['the architect, then gym guy', 'calm', 'warm', 'dry', 'late', 'kind'] })] },
      standings,
    );
    expect(p.traits).not.toContain('the architect, then gym guy');
    expect(p.traits).toHaveLength(MAX_TRAITS);
  });

  it('drops a trait longer than three words and dedupes case-insensitively', () => {
    const [p] = parseEnrichment({ people: [row({ traits: ['Calm', 'calm', 'talks a lot about work'] })] }, standings);
    expect(p.traits).toEqual(['Calm']);
  });

  it('drops a nickname that is a real-name shape, a forbidden term, or not Title Case', () => {
    const [p] = parseEnrichment(
      { people: [row({ nicknames: ['Theo from the Gym', 'Red Flag', 'oat milk', 'Aisle Seven'] })] },
      standings,
    );
    expect(p.nicknames).toEqual(['Aisle Seven']);
  });

  it('returns nothing for a malformed payload', () => {
    expect(parseEnrichment(undefined, [])).toEqual([]);
  });
});
