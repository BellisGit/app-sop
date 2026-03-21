/**
 * 全局类型声明
 */

// Electron API (在 Electron 环境中注入)
interface ElectronAPI {
  minimizeWindow?: () => void;
  maximizeWindow?: () => Promise<void>;
  closeWindow?: () => void;
  isMaximized?: () => Promise<boolean>;
  onMaximizeChange?: (callback: (isMax: boolean) => void) => (() => void) | undefined;
  getStats?: () => Promise<unknown>;
  searchHybrid?: (query: string) => Promise<unknown>;
  suggest?: (query: string, limit: number) => Promise<unknown>;
  setThemeColor?: (color: string) => void;
}

interface CapacitorAppPlugin {
  exitApp?: () => Promise<void>;
}

interface CapacitorPlugins {
  App?: CapacitorAppPlugin;
}

interface Window {
  electronAPI?: ElectronAPI;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: CapacitorPlugins;
    appInfo?: { version?: string };
  };
  cordova?: {
    plugins?: {
      backbutton?: { exitApp?: () => void };
    };
  };
  CAPACITOR?: boolean;
  CAPACITOR_API_URL?: string;
}

// Extend CSSProperties to support -webkit-app-region (Electron title bar drag)
type ExtendedCSSProperties = React.CSSProperties & {
  WebkitAppRegion?: 'drag' | 'no-drag';
};

// API 相关类型
interface ApiResponse<T = unknown> {
  data?: T;
  error?: string;
}

interface LoginResult {
  token: string;
  user: User;
}

interface User {
  id: number;
  username: string;
  must_change_password?: boolean;
}

interface Device {
  id: number;
  uuid: string;
  display_name?: string;
  device_group?: string;
  sequence_num?: string;
  current_job?: string;
  assigned_jobs?: string;
  status?: string;
}

interface SearchResult {
  id?: number;
  image_path?: string;
  imageUrl?: string;
  job_name?: string;
  page_num?: number;
  similarity?: number;
}

interface OtaUpdate {
  version: string;
  filename?: string;
  size?: number;
  note?: string;
  downloadUrl: string;
}

interface CommandPayload {
  image_path?: string;
  job_name?: string;
}

interface SSECommand {
  type: 'show_image' | 'show_job' | 'set_fullscreen' | 'exit_fullscreen' | 'clear' | 'bundle_update';
  payload?: CommandPayload & { version?: string; downloadUrl?: string };
}

// 全局图片路径
declare module '*.png' {
  const value: string;
  export default value;
}
declare module '*.svg' {
  const value: string;
  export default value;
}
