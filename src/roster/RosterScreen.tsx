import { appExtraction } from '../extract/app-extraction';
import { useExtractionState } from '../extract/useExtraction';
import { useActiveTab } from '../navigation/AppShell';
import { reportError } from '../observability/sentry';
import { openAppStore } from '../store/app-store';
import { appRosterChanges } from './roster-changes';
import { RosterView } from './RosterView';
import { useRoster } from './useRoster';

const onError = (error: unknown) => reportError(error, 'roster');

/** Container: the roster from the shared local store (goodparts-xc4g), reloaded on each visit and after each extraction. */
export function RosterScreen() {
  const active = useActiveTab() === 'roster';
  const { extractedRuns } = useExtractionState(appExtraction);
  const { state, lastChange, rename, pick, unpick, undo, history, retry } = useRoster({
    openStore: openAppStore,
    active,
    extractedRuns,
    onError,
    onChanged: appRosterChanges.bump,
  });
  return (
    <RosterView
      state={state}
      lastChange={lastChange}
      onRename={rename}
      onPick={pick}
      onUnpick={unpick}
      onUndo={undo}
      loadHistory={history}
      onRetry={retry}
    />
  );
}
