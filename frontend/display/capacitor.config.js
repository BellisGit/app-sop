"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config = {
    appId: 'com.sop.display',
    appName: 'SOP展示端',
    webDir: '../build',
    plugins: {
        SplashScreen: {
            launchShowDuration: 2000,
            backgroundColor: '#26A69A',
            showSpinner: false
        },
        CapacitorUpdater: {
            // 禁用 Capgo 自动更新，使用自定义 APK 安装流程
            autoUpdate: false
        }
    }
};
exports.default = config;
