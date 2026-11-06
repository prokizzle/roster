import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { localIsoDate } from '../episode/sample-week';
import { reportError } from '../observability/sentry';
import { openAppStore } from '../store/app-store';
import { NotesView } from './NotesView';
import { useWeekNotes } from './useWeekNotes';

const today = () => localIsoDate();
const onError = (error: unknown) => reportError(error, 'notes');

/** Container: this week's notes from the protected local store (goodparts-4h8f). */
export function NotesScreen() {
  const { state, add, update, remove, retry } = useWeekNotes({ openStore: openAppStore, today, onError });
  // The tab sits under App's SafeAreaView top padding, which keyboard avoidance must count.
  const { top } = useSafeAreaInsets();
  return <NotesView state={state} keyboardOffset={top} onAdd={add} onUpdate={update} onRemove={remove} onRetry={retry} />;
}
