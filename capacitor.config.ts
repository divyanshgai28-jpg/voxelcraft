import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.voxelcraft.sandbox',
  appName: 'VoxelCraft',
  webDir: 'dist',
  android: {
    backgroundColor: '#87CEEB',
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
