import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';

/** Expo Go store client — remote push is unavailable (SDK 53+ Android hard ERROR if requested). */
export function isExpoGo(): boolean {
  try {
    return isRunningInExpoGo();
  } catch {
    return false;
  }
}

/**
 * Remote Expo push (getExpoPushTokenAsync) is not supported in Expo Go.
 * Local scheduled notifications still work for dose alarms.
 */
export function remotePushSupported(): boolean {
  if (Platform.OS === 'web') return false;
  if (isExpoGo()) return false;
  return Platform.OS === 'ios' || Platform.OS === 'android';
}
