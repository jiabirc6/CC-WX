import { registerPlugin } from '@capacitor/core';
import { isNativeApp } from './api';

// 每次发布前端热更新时递增（publish-ota.sh 会自动更新此值）
export const BUILT_WEB_VERSION = '2.0.0';
export const BUILT_APP_VERSION = '1.3.0';
export const BUILT_APP_CODE = 2;

const NativeHotUpdater = registerPlugin('HotUpdater');

export function compareVersions(a = '', b = '') {
  const pa = String(a).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export async function getLocalUpdateInfo() {
  if (!isNativeApp()) {
    return {
      isNative: false,
      nativeVersionName: BUILT_APP_VERSION,
      nativeVersionCode: BUILT_APP_CODE,
      webVersion: BUILT_WEB_VERSION,
      isCustomBundle: false,
    };
  }
  try {
    const info = await NativeHotUpdater.getInfo();
    return {
      isNative: true,
      nativeVersionName: info.nativeVersionName || BUILT_APP_VERSION,
      nativeVersionCode: Number(info.nativeVersionCode || BUILT_APP_CODE),
      webVersion: BUILT_WEB_VERSION,
      activeOtaVersion: info.activeWebVersion || '',
      isCustomBundle: Boolean(info.isCustomBundle),
      bundlePath: info.bundlePath || '',
    };
  } catch {
    return {
      isNative: true,
      nativeVersionName: BUILT_APP_VERSION,
      nativeVersionCode: BUILT_APP_CODE,
      webVersion: BUILT_WEB_VERSION,
      isCustomBundle: false,
    };
  }
}

export async function applyHotUpdate(url, version) {
  if (!isNativeApp()) {
    window.location.reload();
    return { ok: true };
  }
  return NativeHotUpdater.downloadAndApply({ url, version });
}

export async function resetHotUpdate() {
  if (!isNativeApp()) return { ok: true };
  return NativeHotUpdater.resetToBuiltin();
}
