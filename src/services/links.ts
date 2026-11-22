import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

/** Open an outside web page (a program's sign-up, a benefit's application) in a new tab or the in-app browser. */
export function openLink(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
  else WebBrowser.openBrowserAsync(url);
}
