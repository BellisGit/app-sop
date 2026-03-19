import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sop.search',
  appName: 'SOPSearch',
  webDir: 'build',
  server: {
    hostname: 'sop-search',
    androidScheme: 'https'
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#f5f5f5',
      showSpinner: false
    }
  }
};

export default config;
