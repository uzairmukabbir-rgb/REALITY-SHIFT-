import type { CapacitorConfig } from '@capacitor/cli';
const serverUrl = process.env.CAP_SERVER_URL;
if (!serverUrl || !serverUrl.startsWith('https://')) throw new Error('Set CAP_SERVER_URL to the deployed HTTPS game server before building Android.');
const config: CapacitorConfig = { appId:'com.realityshift.game', appName:'REALITY SHIFT', webDir:'public', server:{url:serverUrl}, android:{allowMixedContent:false} };
export default config;
