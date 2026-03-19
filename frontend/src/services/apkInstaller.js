/**
 * APK 安装器 - 使用 @capacitor/filesystem + @capawesome-team/capacitor-file-opener
 * 1. 下载 APK 到应用缓存目录
 * 2. 触发系统 APK 安装界面
 */
import { registerPlugin } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';

const FileOpener = registerPlugin('FileOpener');

/**
 * 下载 APK 并触发安装
 * @param {string} downloadUrl - APK 下载地址
 * @returns {Promise<{success: boolean, message: string}>}
 */
export async function downloadAndInstallApk(downloadUrl) {
  const filename = 'sop-update-' + Date.now() + '.apk';

  // 下载 APK 到缓存目录
  await Filesystem.downloadFile({
    url: downloadUrl,
    path: filename,
    directory: Directory.Cache,
  });

  // 通过 FileOpener 触发安装
  // FileOpener 使用 FileProvider 访问缓存目录的 APK 文件
  await FileOpener.openFile({
    path: filename,
    mimeType: 'application/vnd.android.package-archive',
  });

  return { success: true, message: '安装程序已启动，请在提示时确认安装' };
}

export default { downloadAndInstallApk };
