import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { mondayOf } from '../episode/sample-week';
import type { RosterStore } from '../store/roster-store';

/**
 * This week's note count for the Episode tab's fallback line (goodparts-fzhh). Read-only: it never
 * creates the week, unlike the Notes tab. Counted while `active` (the tab is on screen) and again
 * when the app returns to the foreground; undefined until counted or when the store fails, so the
 * line shows only a real number.
 */
export function useWeekNoteCount(openStore: () => Promise<RosterStore>, today: () => string, active: boolean): number | undefined {
  const [count, setCount] = useState<number | undefined>(undefined);
  // Only the newest count may land: a slow, older recount never overwrites a newer one.
  const latest = useRef(0);

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    const recount = () => {
      const run = ++latest.current;
      const current = () => live && run === latest.current;
      countWeek(openStore, today())
        .then((n) => current() && setCount(n))
        .catch(() => current() && setCount(undefined));
    };
    recount();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') recount();
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, [active, openStore, today]);

  return count;
}

async function countWeek(openStore: () => Promise<RosterStore>, date: string): Promise<number> {
  const store = await openStore();
  const monday = mondayOf(date);
  const week = (await store.listWeeks()).find((w) => w.startsOn === monday);
  return week ? (await store.notesForWeek(week.id)).length : 0;
}
