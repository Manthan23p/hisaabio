import type { CapacitorConfig } from '@capacitor/cli';

// Android app wrapper: the built web app (dist/) is bundled inside the APK,
// so it runs fully offline and stores data in the app's own IndexedDB.
const config: CapacitorConfig = {
  appId: 'com.hostelsplit.app',
  appName: 'Hisaabio',
  webDir: 'dist',
  android: {
    // The Android project lives next to this folder: ../Android
    path: '../Android',
    // Matches the launch animation, so there is no light flash before it starts.
    backgroundColor: '#1b1846',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
