package com.sop.display;

import android.os.Bundle;
import android.util.Log;
import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "MainActivity";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 1. 注册 BundleUpdater 插件（必须在 super.onCreate 之前）
        registerPlugin(BundleUpdaterPlugin.class);

        // 2. 调用父类（创建 Bridge + 加载 WebView）
        super.onCreate(savedInstanceState);

        // 3. 如果存在已下载的 bundle，立即切换到它
        //    - setServerBasePath() 会触发 WebView reload，使新 bundle 生效
        //    - 初次安装或清除数据后，getSavedBundlePath 返回 null，正常加载 APK 内置资源
        String savedPath = BundleUpdaterPlugin.getSavedBundlePath(this);
        if (savedPath != null) {
            Log.i(TAG, "[BundleOTA] 启动时加载已保存 bundle: " + savedPath);
            getBridge().setServerBasePath(savedPath);
        } else {
            Log.i(TAG, "[BundleOTA] 无已保存 bundle，使用内置资源");
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        // 返回键 / ESC：先退出全屏，再退出 app
        if (keyCode == KeyEvent.KEYCODE_BACK || keyCode == KeyEvent.KEYCODE_ESCAPE) {
            if (getWindow().getDecorView().getSystemUiVisibility() != 0) {
                getWindow().getDecorView().setSystemUiVisibility(0);
                return true;
            }
            finish();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }
}
