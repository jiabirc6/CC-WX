import { Capacitor, registerPlugin } from '@capacitor/core';
import { apiUrl, getAccessToken, isNativeApp } from './api';

const NativeRecorder = registerPlugin('AudioRecorder');

// Web 浏览器端降级状态（供 /m/ 移动网页使用）
let webStream = null;
let webRecorder = null;
let webChunks = [];
let webAudioCtx = null;
let webAnalyser = null;
let webDataArr = null;
let webState = 'idle'; // idle | recording | paused
let webAccumMs = 0;
let webSegStart = 0;

function pickWebMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const cands = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const m of cands) {
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
}

function getWebAmplitude() {
  if (!webAnalyser || !webDataArr || webState !== 'recording') return 0;
  try {
    webAnalyser.getByteTimeDomainData(webDataArr);
    let sum = 0;
    for (let i = 0; i < webDataArr.length; i++) {
      const v = (webDataArr[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / webDataArr.length);
    return Math.min(100, Math.round(rms * 260));
  } catch {
    return 0;
  }
}

function cleanupWeb() {
  try {
    if (webStream) {
      webStream.getTracks().forEach((t) => t.stop());
    }
  } catch {
    // ignore
  }
  try {
    if (webAudioCtx) webAudioCtx.close();
  } catch {
    // ignore
  }
  webStream = null;
  webRecorder = null;
  webAudioCtx = null;
  webAnalyser = null;
  webDataArr = null;
  webState = 'idle';
  webAccumMs = 0;
  webSegStart = 0;
}

export function isNativeRecorderAvailable() {
  return isNativeApp() && Capacitor.isPluginAvailable('AudioRecorder');
}

export async function getRecorderStatus() {
  if (isNativeRecorderAvailable()) {
    return NativeRecorder.getStatus();
  }
  let dur = webAccumMs;
  if (webState === 'recording' && webSegStart > 0) {
    dur += Math.max(0, Date.now() - webSegStart);
  }
  return {
    state: webState,
    durationMs: dur,
    amplitude: getWebAmplitude(),
    filePath: '',
    error: '',
  };
}

export async function startRecording() {
  if (isNativeRecorderAvailable()) {
    return NativeRecorder.startRecording();
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('当前浏览器不支持麦克风录音，请使用 Wisp 安卓 App 或 HTTPS 浏览器');
  }
  cleanupWeb();
  webChunks = [];
  webStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      webAudioCtx = new AC();
      const src = webAudioCtx.createMediaStreamSource(webStream);
      webAnalyser = webAudioCtx.createAnalyser();
      webAnalyser.fftSize = 256;
      src.connect(webAnalyser);
      webDataArr = new Uint8Array(webAnalyser.frequencyBinCount);
    }
  } catch {
    // ignore analyser errors
  }
  const mimeType = pickWebMimeType();
  webRecorder = mimeType ? new MediaRecorder(webStream, { mimeType }) : new MediaRecorder(webStream);
  webRecorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) webChunks.push(ev.data);
  };
  webRecorder.start(500);
  webAccumMs = 0;
  webSegStart = Date.now();
  webState = 'recording';
  return { state: 'recording', durationMs: 0 };
}

export async function pauseRecording() {
  if (isNativeRecorderAvailable()) {
    return NativeRecorder.pauseRecording();
  }
  if (webRecorder && webState === 'recording' && typeof webRecorder.pause === 'function') {
    webRecorder.pause();
    webAccumMs += Math.max(0, Date.now() - webSegStart);
    webSegStart = 0;
    webState = 'paused';
  }
  return getRecorderStatus();
}

export async function resumeRecording() {
  if (isNativeRecorderAvailable()) {
    return NativeRecorder.resumeRecording();
  }
  if (webRecorder && webState === 'paused' && typeof webRecorder.resume === 'function') {
    webRecorder.resume();
    webSegStart = Date.now();
    webState = 'recording';
  }
  return getRecorderStatus();
}

export async function cancelRecording() {
  if (isNativeRecorderAvailable()) {
    return NativeRecorder.cancelRecording();
  }
  try {
    if (webRecorder && webRecorder.state !== 'inactive') {
      webRecorder.stop();
    }
  } catch {
    // ignore
  }
  webChunks = [];
  cleanupWeb();
  return { ok: true };
}

export async function stopRecording() {
  if (isNativeRecorderAvailable()) {
    const res = await NativeRecorder.stopRecording();
    return {
      isNative: true,
      filePath: res.filePath,
      durationMs: res.durationMs || 0,
      sizeBytes: res.sizeBytes || 0,
    };
  }
  if (!webRecorder) {
    throw new Error('当前没有进行中的录音');
  }
  const finalDur =
    webAccumMs + (webState === 'recording' && webSegStart > 0 ? Math.max(0, Date.now() - webSegStart) : 0);
  const mime = webRecorder.mimeType || 'audio/webm';
  const blob = await new Promise((resolve, reject) => {
    webRecorder.onstop = () => {
      try {
        const b = new Blob(webChunks, { type: mime });
        resolve(b);
      } catch (e) {
        reject(e);
      }
    };
    webRecorder.onerror = (ev) => reject(new Error(ev?.error?.message || '停止录音失败'));
    webRecorder.stop();
  });
  webChunks = [];
  cleanupWeb();
  if (!blob || blob.size < 128) {
    throw new Error('录音时间过短，未采集到有效音频');
  }
  return {
    isNative: false,
    blob,
    mimeType: mime,
    durationMs: finalDur,
    sizeBytes: blob.size,
  };
}

/**
 * 上传停止后的录音结果到后端 /api/recorder/upload
 * 原生端走 Java 流式上传（零内存膨胀），网页端走 FormData。
 */
export async function uploadCapturedRecording(
  captured,
  { title = '', category = 'meeting', lang = 'zh', autoAnalyze = 1 } = {}
) {
  const durationSec = Math.round(((captured.durationMs || 0) / 1000) * 10) / 10;
  if (captured.isNative && isNativeRecorderAvailable()) {
    const url = apiUrl('/api/recorder/upload', { withToken: false });
    const res = await NativeRecorder.uploadRecording({
      url,
      token: getAccessToken(),
      filePath: captured.filePath,
      title,
      category,
      lang,
      durationSec,
      autoAnalyze: autoAnalyze ? 1 : 0,
      deleteAfter: true,
    });
    return JSON.parse(res.body || '{}');
  }

  const ext = (captured.mimeType || '').includes('mp4')
    ? 'm4a'
    : (captured.mimeType || '').includes('ogg')
      ? 'ogg'
      : 'webm';
  const fd = new FormData();
  fd.append('file', captured.blob, `recording_${Date.now()}.${ext}`);
  fd.append('title', title);
  fd.append('category', category);
  fd.append('lang', lang);
  fd.append('duration_sec', String(durationSec));
  fd.append('auto_analyze', autoAnalyze ? '1' : '0');

  const url = apiUrl('/api/recorder/upload', { withToken: false });
  const headers = {};
  const tok = getAccessToken();
  if (tok) headers['X-Access-Token'] = tok;
  const resp = await fetch(url, { method: 'POST', headers, body: fd });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const j = await resp.json();
      if (j?.detail) detail = j.detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return resp.json();
}
