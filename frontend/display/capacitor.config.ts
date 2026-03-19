import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sop.display',
  appName: 'SOP展示端',
  webDir: '../build',
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#1e293b',
      showSpinner: false
    },
    CapacitorUpdater: {
      // 禁用 Capgo 自动更新，使用自定义 APK 安装流程
      autoUpdate: false
    }
  }
};

export default config;
