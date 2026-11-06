import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { localIsoDate } from '../episode/sample-week';
import { appExtraction } from '../extract/app-extraction';
import { ExtractionStatus } from '../extract/ExtractionStatus';
import { useExtractionState } from '../extract/useExtraction';
import { reportError } from '../observability/sentry';
import { openAppStore } from '../store/app-store';
import { NotesView } from './NotesView';
import { useWeekNotes } from './useWeekNotes';

const today = () => localIsoDate();
const onError = (error: unknown) => reportError(error, 'notes');
// Each saved change reopens its week; extraction reads it again (goodparts-vj8u).
const onSaved = () => void appExtraction.request();
const retryExtraction = () => void appExtraction.retry();

/** Container: this week's notes from the protected local store (goodparts-4h8f), and the extraction status line. */
export function NotesScreen() {
  const { state, add, update, remove, retry } = useWeekNotes({ openStore: openAppStore, today, onError, onSaved });
  const extraction = useExtractionState(appExtraction);
  // The tab sits under App's SafeAreaView top padding, which keyboard avoidance must count.
  const { top } = useSafeAreaInsets();
  return (
    <NotesView
      state={state}
      keyboardOffset={top}
      status={<ExtractionStatus state={extraction} currentWeekStartsOn={state.status === 'ready' ? state.weekStartsOn : null} onRetry={retryExtraction} />}
      onAdd={add}
      onUpdate={update}
      onRemove={remove}
      onRetry={retry}
    />
  );
}
