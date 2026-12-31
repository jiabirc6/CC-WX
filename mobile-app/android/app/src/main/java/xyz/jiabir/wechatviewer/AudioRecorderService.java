package xyz.jiabir.wechatviewer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;

import androidx.core.app.NotificationCompat;

import java.io.File;

/**
 * 原生前台录音服务：支持息屏 / 锁屏 / 切后台持续录音（AAC .m4a），
 * 通过 ForegroundService (microphone) + PARTIAL_WAKE_LOCK 防止系统休眠断录。
 */
public class AudioRecorderService extends Service {
    public static final String CHANNEL_ID = "wisp_audio_recorder";
    public static final int NOTIFICATION_ID = 21042;

    public static final String ACTION_START = "xyz.jiabir.wechatviewer.REC_START";
    public static final String ACTION_PAUSE = "xyz.jiabir.wechatviewer.REC_PAUSE";
    public static final String ACTION_RESUME = "xyz.jiabir.wechatviewer.REC_RESUME";
    public static final String ACTION_STOP = "xyz.jiabir.wechatviewer.REC_STOP";
    public static final String ACTION_CANCEL = "xyz.jiabir.wechatviewer.REC_CANCEL";

    private static final Object LOCK = new Object();
    private static volatile AudioRecorderService instance;
    private static volatile String state = "idle"; // idle | recording | paused
    private static volatile String currentFilePath = "";
    private static volatile long accumulatedMs = 0L;
    private static volatile long segmentStartElapsed = 0L;
    private static volatile String lastError = "";

    private MediaRecorder recorder;
    private PowerManager.WakeLock wakeLock;

    public static class Snapshot {
        public final String state;
        public final long durationMs;
        public final int amplitude;
        public final String filePath;
        public final String error;

        public Snapshot(String state, long durationMs, int amplitude, String filePath, String error) {
            this.state = state;
            this.durationMs = durationMs;
            this.amplitude = amplitude;
            this.filePath = filePath;
            this.error = error;
        }
    }

    public static Snapshot getSnapshot() {
        synchronized (LOCK) {
            long dur = accumulatedMs;
            if ("recording".equals(state) && segmentStartElapsed > 0) {
                dur += Math.max(0L, SystemClock.elapsedRealtime() - segmentStartElapsed);
            }
            int amp = 0;
            if ("recording".equals(state) && instance != null && instance.recorder != null) {
                try {
                    int maxAmp = instance.recorder.getMaxAmplitude();
                    // 映射到 0..100 便于前端绘声波条
                    amp = Math.min(100, (int) Math.round(Math.sqrt(Math.max(0, maxAmp) / 32767.0) * 100.0));
                } catch (Exception ignored) {
                    amp = 0;
                }
            }
            return new Snapshot(state, dur, amp, currentFilePath, lastError);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        ensureNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_START.equals(action)) {
            String path = intent.getStringExtra("filePath");
            startForegroundWithNotice("正在录音中（息屏不中断）");
            startRecorderInternal(path);
        } else if (ACTION_PAUSE.equals(action)) {
            pauseRecorderInternal();
        } else if (ACTION_RESUME.equals(action)) {
            resumeRecorderInternal();
        } else if (ACTION_STOP.equals(action)) {
            stopRecorderInternal(false);
            stopSelf();
        } else if (ACTION_CANCEL.equals(action)) {
            stopRecorderInternal(true);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Wisp 后台录音",
                NotificationManager.IMPORTANCE_LOW
            );
            ch.setDescription("保持息屏与后台录音不中断");
            ch.setSound(null, null);
            ch.enableVibration(false);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.createNotificationChannel(ch);
            }
        }
    }

    private Notification buildNotification(String text) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, piFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Wisp 录音采集")
            .setContentText(text)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(pi)
            .build();
    }

    private void startForegroundWithNotice(String text) {
        Notification notification = buildNotification(text);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void updateNotice(String text) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(NOTIFICATION_ID, buildNotification(text));
        }
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "wisp:AudioRecorderWakeLock");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                // 最长保活 4 小时，避免异常泄漏耗电
                wakeLock.acquire(4L * 60L * 60L * 1000L);
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        }
    }

    private void startRecorderInternal(String filePath) {
        synchronized (LOCK) {
            releaseRecorderOnly();
            lastError = "";
            if (filePath == null || filePath.isEmpty()) {
                File dir = new File(getCacheDir(), "wisp_recordings");
                if (!dir.exists()) dir.mkdirs();
                filePath = new File(dir, "rec_" + System.currentTimeMillis() + ".m4a").getAbsolutePath();
            }
            try {
                File f = new File(filePath);
                if (f.getParentFile() != null && !f.getParentFile().exists()) {
                    f.getParentFile().mkdirs();
                }
                MediaRecorder mr = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? new MediaRecorder(this)
                    : new MediaRecorder();
                mr.setAudioSource(MediaRecorder.AudioSource.MIC);
                mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
                mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
                mr.setAudioChannels(1);
                mr.setAudioSamplingRate(16000);
                mr.setAudioEncodingBitRate(64000);
                mr.setOutputFile(filePath);
                mr.prepare();
                mr.start();

                recorder = mr;
                currentFilePath = filePath;
                accumulatedMs = 0L;
                segmentStartElapsed = SystemClock.elapsedRealtime();
                state = "recording";
                acquireWakeLock();
            } catch (Exception e) {
                lastError = "启动录音失败: " + e.getMessage();
                state = "idle";
                currentFilePath = "";
                releaseRecorderOnly();
                releaseWakeLock();
                stopForeground(true);
                stopSelf();
            }
        }
    }

    private void pauseRecorderInternal() {
        synchronized (LOCK) {
            if (!"recording".equals(state) || recorder == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                try {
                    recorder.pause();
                    if (segmentStartElapsed > 0) {
                        accumulatedMs += Math.max(0L, SystemClock.elapsedRealtime() - segmentStartElapsed);
                    }
                    segmentStartElapsed = 0L;
                    state = "paused";
                    updateNotice("录音已暂停（点击返回继续）");
                } catch (Exception e) {
                    lastError = "暂停失败: " + e.getMessage();
                }
            }
        }
    }

    private void resumeRecorderInternal() {
        synchronized (LOCK) {
            if (!"paused".equals(state) || recorder == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                try {
                    recorder.resume();
                    segmentStartElapsed = SystemClock.elapsedRealtime();
                    state = "recording";
                    updateNotice("正在录音中（息屏不中断）");
                } catch (Exception e) {
                    lastError = "继续录音失败: " + e.getMessage();
                }
            }
        }
    }

    private void stopRecorderInternal(boolean deleteFile) {
        synchronized (LOCK) {
            if ("recording".equals(state) && segmentStartElapsed > 0) {
                accumulatedMs += Math.max(0L, SystemClock.elapsedRealtime() - segmentStartElapsed);
            }
            segmentStartElapsed = 0L;
            if (recorder != null) {
                try {
                    recorder.stop();
                } catch (Exception ignored) {
                }
                releaseRecorderOnly();
            }
            if (deleteFile && currentFilePath != null && !currentFilePath.isEmpty()) {
                try {
                    new File(currentFilePath).delete();
                } catch (Exception ignored) {
                }
                currentFilePath = "";
                accumulatedMs = 0L;
            }
            state = "idle";
            releaseWakeLock();
            stopForeground(true);
        }
    }

    private void releaseRecorderOnly() {
        if (recorder != null) {
            try {
                recorder.reset();
            } catch (Exception ignored) {
            }
            try {
                recorder.release();
            } catch (Exception ignored) {
            }
            recorder = null;
        }
    }

    @Override
    public void onDestroy() {
        stopRecorderInternal(false);
        if (instance == this) {
            instance = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
