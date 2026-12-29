package xyz.jiabir.wechatviewer;

import android.app.Activity;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.plugin.WebView;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@CapacitorPlugin(name = "HotUpdater")
public class HotUpdaterPlugin extends Plugin {
    private static final String OTA_PREFS = "WxHotUpdaterPrefs";
    private static final String KEY_WEB_VERSION = "activeWebVersion";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getInfo(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo pi = pm.getPackageInfo(getContext().getPackageName(), 0);
            long vCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pi.getLongVersionCode()
                : pi.versionCode;
            ret.put("nativeVersionName", pi.versionName != null ? pi.versionName : "1.0.0");
            ret.put("nativeVersionCode", vCode);
        } catch (Exception e) {
            ret.put("nativeVersionName", "1.3.0");
            ret.put("nativeVersionCode", 2);
        }

        SharedPreferences webPrefs = getContext().getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE);
        String savedPath = webPrefs.getString(WebView.CAP_SERVER_PATH, "");
        boolean hasCustom = savedPath != null && !savedPath.isEmpty() && new File(savedPath, "index.html").isFile();

        SharedPreferences otaPrefs = getContext().getSharedPreferences(OTA_PREFS, Activity.MODE_PRIVATE);
        String activeWebVer = hasCustom ? otaPrefs.getString(KEY_WEB_VERSION, "") : "";

        ret.put("isCustomBundle", hasCustom);
        ret.put("activeWebVersion", activeWebVer);
        ret.put("bundlePath", hasCustom ? savedPath : "assets/public");
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndApply(PluginCall call) {
        String downloadUrl = call.getString("url", "");
        String version = call.getString("version", "");
        if (downloadUrl == null || downloadUrl.isEmpty()) {
            call.reject("缺少热更新包下载地址");
            return;
        }
        String safeVer = (version == null || version.isEmpty() ? String.valueOf(System.currentTimeMillis()) : version)
            .replaceAll("[^A-Za-z0-9._-]", "_");

        executor.execute(() -> {
            File bundlesRoot = new File(getContext().getFilesDir(), "ota_bundles");
            if (!bundlesRoot.exists()) bundlesRoot.mkdirs();

            File zipFile = new File(bundlesRoot, "tmp_" + safeVer + ".zip");
            File targetDir = new File(bundlesRoot, "v_" + safeVer + "_" + System.currentTimeMillis());

            try {
                // 1. 下载热更新 zip 包
                HttpURLConnection conn = (HttpURLConnection) new URL(downloadUrl).openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(60000);
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Cache-Control", "no-cache");
                int code = conn.getResponseCode();
                if (code != 200) {
                    throw new RuntimeException("下载失败 HTTP " + code);
                }
                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(zipFile)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                    }
                } finally {
                    conn.disconnect();
                }

                // 2. 解压并校验 zip-slip 与 index.html
                if (!targetDir.mkdirs()) {
                    throw new RuntimeException("无法创建解压目录");
                }
                String canonicalRoot = targetDir.getCanonicalPath() + File.separator;
                try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
                    ZipEntry entry;
                    byte[] buf = new byte[16384];
                    while ((entry = zis.getNextEntry()) != null) {
                        File outFile = new File(targetDir, entry.getName());
                        String canonicalOut = outFile.getCanonicalPath();
                        if (!canonicalOut.startsWith(canonicalRoot)) {
                            throw new RuntimeException("非法压缩包路径: " + entry.getName());
                        }
                        if (entry.isDirectory()) {
                            outFile.mkdirs();
                        } else {
                            File parent = outFile.getParentFile();
                            if (parent != null && !parent.exists()) parent.mkdirs();
                            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                                int n;
                                while ((n = zis.read(buf)) > 0) {
                                    fos.write(buf, 0, n);
                                }
                            }
                        }
                        zis.closeEntry();
                    }
                }
                zipFile.delete();

                File indexHtml = new File(targetDir, "index.html");
                if (!indexHtml.isFile()) {
                    deleteRecursive(targetDir);
                    throw new RuntimeException("更新包缺少 index.html，已自动取消");
                }

                // 3. 持久化路径与版本号，清理旧版本目录
                String finalPath = targetDir.getAbsolutePath();
                getContext().getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE)
                    .edit()
                    .putString(WebView.CAP_SERVER_PATH, finalPath)
                    .apply();
                getContext().getSharedPreferences(OTA_PREFS, Activity.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_WEB_VERSION, version)
                    .apply();

                File[] children = bundlesRoot.listFiles();
                if (children != null) {
                    for (File f : children) {
                        if (!f.getAbsolutePath().equals(finalPath)) {
                            deleteRecursive(f);
                        }
                    }
                }

                // 4. 在主线程切换 Capacitor WebView 根目录并热重载
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("version", version);
                ret.put("path", finalPath);
                call.resolve(ret);

                getActivity().runOnUiThread(() -> bridge.setServerBasePath(finalPath));
            } catch (Exception e) {
                zipFile.delete();
                deleteRecursive(targetDir);
                call.reject("热更新失败: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void resetToBuiltin(PluginCall call) {
        getContext().getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE)
            .edit()
            .remove(WebView.CAP_SERVER_PATH)
            .apply();
        getContext().getSharedPreferences(OTA_PREFS, Activity.MODE_PRIVATE)
            .edit()
            .remove(KEY_WEB_VERSION)
            .apply();

        File bundlesRoot = new File(getContext().getFilesDir(), "ota_bundles");
        deleteRecursive(bundlesRoot);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);

        getActivity().runOnUiThread(() -> bridge.setServerAssetPath("public"));
    }

    private static void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] kids = f.listFiles();
            if (kids != null) {
                for (File k : kids) deleteRecursive(k);
            }
        }
        f.delete();
    }
}
