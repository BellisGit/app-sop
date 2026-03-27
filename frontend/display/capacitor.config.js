"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config = {
    appId: 'com.sop.display',
    appName: 'SOP展示端',
    webDir: '../build',
    server: {
        // 留空让 Capacitor 从本地 assets 加载，但使用 http scheme
        androidScheme: 'http',
    },
    android: {
        allowMixedContent: true,
    },
    plugins: {
        SplashScreen: {
            launchShowDuration: 2000,
            backgroundColor: '#26A69A',
            showSpinner: false
        },
        CapacitorUpdater: {
            autoUpdate: false
        }
    }
};
exports.default = config;
