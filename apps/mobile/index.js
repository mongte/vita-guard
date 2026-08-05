/**
 * Custom entry: Expo Go notification guards MUST run before expo-router
 * loads Home → dose-alarms → expo-notifications (import-time console.error).
 */
import './src/shared/lib/install-expo-go-guards';
import 'expo-router/entry';
