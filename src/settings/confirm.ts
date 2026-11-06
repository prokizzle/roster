import { Alert } from 'react-native';
import { SETTINGS } from '../onboarding/copy';

/** Asks before "Delete everything"; resolves true only when the person taps Delete. */
export type ConfirmDelete = () => Promise<boolean>;

export const alertConfirmDelete: ConfirmDelete = () =>
  new Promise((resolve) => {
    Alert.alert(
      SETTINGS.confirmTitle,
      SETTINGS.confirmBody,
      [
        { text: SETTINGS.confirmCancel, style: 'cancel', onPress: () => resolve(false) },
        { text: SETTINGS.confirmDelete, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
