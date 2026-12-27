import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAP_SERVER_URL || 'http://127.0.0.1:3000';

const config: CapacitorConfig = {
  appId: 'com.realityshift.game',
  appName: 'REALITY SHIFT',
  webDir: 'public',
  ...(serverUrl ? { server: { url: serverUrl, cleartext: serverUrl.startsWith('http://') } } : {}),
  android: { allowMixedContent: false }
};

export default config;
