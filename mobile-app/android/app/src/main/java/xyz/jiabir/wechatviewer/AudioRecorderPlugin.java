package xyz.jiabir.wechatviewer;

import android.Manifest;
import android.content.Intent;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Wisp 原生录音 Capacitor 插件：
 * - 动态申请麦克风权限
 * - 驱动 AudioRecorderService 息屏/后台稳定录制 AAC (.m4a)
 * - 原生流式 multipart 上传（支持几十 MB 长录音零内存膨胀）
 */
@CapacitorPlugin(
    name = "AudioRecorder",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class AudioRecorderPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getStatus(PluginCall call) {
        AudioRecorderService.Snapshot snap = AudioRecorderService.getSnapshot();
        JSObject ret = new JSObject();
        ret.put("state", snap.state);
        ret.put("durationMs", snap.durationMs);
        ret.put("amplitude", snap.amplitude);
        ret.put("filePath", snap.filePath != null ? snap.filePath : "");
        ret.put("error", snap.error != null ? snap.error : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void startRecording(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "onMicPermissionResult");
            return;
        }
        // Android 13+ 顺手请求通知权限（即使拒绝也允许录音，仅用于通知栏提示）
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "onNotifPermissionResult");
            return;
        }
        doStartRecording(call);
    }

    @PermissionCallback
    private void onMicPermissionResult(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("未授予麦克风录音权限，请在系统设置中允许 Wisp 使用麦克风");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "onNotifPermissionResult");
            return;
        }
        doStartRecording(call);
    }

    @PermissionCallback
    private void onNotifPermissionResult(PluginCall call) {
        // 无论通知权限是否允许，麦克风已授权即可正常启动录音
        doStartRecording(call);
    }

    private void doStartRecording(PluginCall call) {
        try {
            File dir = new File(getContext().getCacheDir(), "wisp_recordings");
            if (!dir.exists()) dir.mkdirs();
            String path = new File(dir, "rec_" + System.currentTimeMillis() + ".m4a").getAbsolutePath();

            Intent intent = new Intent(getContext(), AudioRecorderService.class);
            intent.setAction(AudioRecorderService.ACTION_START);
            intent.putExtra("filePath", path);
            ContextCompat.startForegroundService(getContext(), intent);

            // 短暂等待 MediaRecorder 初始化完成，立即暴露任何硬件报错
            executor.execute(() -> {
                try {
                    Thread.sleep(260);
                } catch (InterruptedException ignored) {
                }
                AudioRecorderService.Snapshot snap = AudioRecorderService.getSnapshot();
                if (snap.error != null && !snap.error.isEmpty()) {
                    call.reject(snap.error);
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("state", snap.state);
                ret.put("filePath", snap.filePath);
                ret.put("durationMs", snap.durationMs);
                call.resolve(ret);
            });
        } catch (Exception e) {
            call.reject("无法启动录音服务: " + e.getMessage());
        }
    }

    @PluginMethod
    public void pauseRecording(PluginCall call) {
        Intent intent = new Intent(getContext(), AudioRecorderService.class);
        intent.setAction(AudioRecorderService.ACTION_PAUSE);
        getContext().startService(intent);
        executor.execute(() -> {
            try { Thread.sleep(120); } catch (InterruptedException ignored) {}
            getStatus(call);
        });
    }

    @PluginMethod
    public void resumeRecording(PluginCall call) {
        Intent intent = new Intent(getContext(), AudioRecorderService.class);
        intent.setAction(AudioRecorderService.ACTION_RESUME);
        getContext().startService(intent);
        executor.execute(() -> {
            try { Thread.sleep(120); } catch (InterruptedException ignored) {}
            getStatus(call);
        });
    }

    @PluginMethod
    public void cancelRecording(PluginCall call) {
        Intent intent = new Intent(getContext(), AudioRecorderService.class);
        intent.setAction(AudioRecorderService.ACTION_CANCEL);
        getContext().startService(intent);
        executor.execute(() -> {
            try { Thread.sleep(150); } catch (InterruptedException ignored) {}
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void stopRecording(PluginCall call) {
        AudioRecorderService.Snapshot before = AudioRecorderService.getSnapshot();
        String filePath = before.filePath;
        long durMs = before.durationMs;

        Intent intent = new Intent(getContext(), AudioRecorderService.class);
        intent.setAction(AudioRecorderService.ACTION_STOP);
        getContext().startService(intent);

        executor.execute(() -> {
            try { Thread.sleep(260); } catch (InterruptedException ignored) {}
            AudioRecorderService.Snapshot after = AudioRecorderService.getSnapshot();
            long finalDur = Math.max(durMs, after.durationMs);
            File f = filePath != null && !filePath.isEmpty() ? new File(filePath) : null;
            if (f == null || !f.isFile() || f.length() < 128) {
                call.reject("录音时间过短或音频文件未生成");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("filePath", f.getAbsolutePath());
            ret.put("durationMs", finalDur);
            ret.put("sizeBytes", f.length());
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void uploadRecording(PluginCall call) {
        String urlStr = call.getString("url", "");
        String token = call.getString("token", "");
        String filePath = call.getString("filePath", "");
        String title = call.getString("title", "");
        String category = call.getString("category", "meeting");
        String lang = call.getString("lang", "zh");
        double durationSec = call.getDouble("durationSec", 0.0);
        int autoAnalyze = call.getInt("autoAnalyze", 1);
        boolean deleteAfter = call.getBoolean("deleteAfter", true);

        if (urlStr == null || urlStr.isEmpty() || filePath == null || filePath.isEmpty()) {
            call.reject("缺少上传地址或录音文件路径");
            return;
        }
        File file = new File(filePath);
        if (!file.isFile()) {
            call.reject("本地录音文件不存在");
            return;
        }

        executor.execute(() -> {
            String boundary = "----WispBoundary" + System.currentTimeMillis();
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(urlStr).openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(180000);
                conn.setDoOutput(true);
                conn.setDoInput(true);
                conn.setUseCaches(false);
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
                if (token != null && !token.isEmpty()) {
                    conn.setRequestProperty("X-Access-Token", token);
                }

                try (OutputStream out = new BufferedOutputStream(conn.getOutputStream())) {
                    writeFormField(out, boundary, "title", title != null ? title : "");
                    writeFormField(out, boundary, "category", category != null ? category : "meeting");
                    writeFormField(out, boundary, "lang", lang != null ? lang : "zh");
                    writeFormField(out, boundary, "duration_sec", String.valueOf(durationSec));
                    writeFormField(out, boundary, "auto_analyze", String.valueOf(autoAnalyze));

                    String header = "--" + boundary + "\r\n"
                        + "Content-Disposition: form-data; name=\"file\"; filename=\"" + file.getName() + "\"\r\n"
                        + "Content-Type: audio/mp4\r\n\r\n";
                    out.write(header.getBytes(StandardCharsets.UTF_8));
                    try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                        }
                    }
                    out.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
                    out.flush();
                }

                int code = conn.getResponseCode();
                InputStream respStream = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
                String body = readAll(respStream);

                if (code < 200 || code >= 300) {
                    String msg = "HTTP " + code;
                    try {
                        JSObject errObj = new JSObject(body);
                        String detail = errObj.getString("detail");
                        if (detail != null && !detail.isEmpty()) msg = detail;
                    } catch (Exception ignored) {
                    }
                    call.reject(msg);
                    return;
                }

                if (deleteAfter) {
                    try { file.delete(); } catch (Exception ignored) {}
                }
                JSObject ret = new JSObject();
                ret.put("body", body);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("上传录音失败: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private static void writeFormField(OutputStream out, String boundary, String name, String value) throws Exception {
        String part = "--" + boundary + "\r\n"
            + "Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n"
            + value + "\r\n";
        out.write(part.getBytes(StandardCharsets.UTF_8));
    }

    private static String readAll(InputStream in) throws Exception {
        if (in == null) return "";
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) {
            bos.write(buf, 0, n);
        }
        return bos.toString("UTF-8");
    }
}
