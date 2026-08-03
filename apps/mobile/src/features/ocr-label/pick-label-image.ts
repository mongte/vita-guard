import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export type PickLabelResult =
  | { ok: true; uri: string }
  | { ok: false; reason: 'cancelled' | 'permission' | 'unavailable' | 'error' };

/**
 * Camera (preferred) or library pick for a single product-label photo.
 * Local URI only — caller extracts tokens; photo is not uploaded.
 */
export async function pickLabelImage(
  source: 'camera' | 'library' = 'camera',
): Promise<PickLabelResult> {
  if (Platform.OS === 'web') {
    return { ok: false, reason: 'unavailable' };
  }

  try {
    if (source === 'camera') {
      const cam = await ImagePicker.requestCameraPermissionsAsync();
      if (!cam.granted) return { ok: false, reason: 'permission' };
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        allowsEditing: false,
        exif: false,
      });
      if (result.canceled || !result.assets[0]?.uri) {
        return { ok: false, reason: 'cancelled' };
      }
      return { ok: true, uri: result.assets[0].uri };
    }

    const lib = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!lib.granted) return { ok: false, reason: 'permission' };
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: false,
      exif: false,
    });
    if (result.canceled || !result.assets[0]?.uri) {
      return { ok: false, reason: 'cancelled' };
    }
    return { ok: true, uri: result.assets[0].uri };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
