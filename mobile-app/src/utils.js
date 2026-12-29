import { replaceWeChatEmojis } from './wechatEmoji';

const AVATAR_COLORS = [
  '#07C160', '#10AEFF', '#FA9D3B', '#6467EF',
  '#FA5151', '#2B9939', '#00A4FF', '#E6A23C',
  '#8B5CF6', '#EC4899', '#14B8A6', '#F97316',
];

export function avatarColor(key = '') {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function avatarLetter(name = '') {
  const s = (name || '?').trim();
  if (!s) return '?';
  return Array.from(s)[0].toUpperCase();
}

export function fmtChatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `${hh}:${mm}`;

  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yest.getFullYear() &&
    d.getMonth() === yest.getMonth() &&
    d.getDate() === yest.getDate()
  ) {
    return '昨天';
  }

  const diffDays = Math.floor((now - d) / 86400000);
  if (diffDays > 0 && diffDays < 7) {
    const wk = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return wk[d.getDay()];
  }
  const M = d.getMonth() + 1;
  const D = d.getDate();
  if (d.getFullYear() === now.getFullYear()) return `${M}/${D}`;
  return `${String(d.getFullYear()).slice(2)}/${M}/${D}`;
}

export function fmtMsgDividerTime(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `${hh}:${mm}`;

  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yest.getFullYear() &&
    d.getMonth() === yest.getMonth() &&
    d.getDate() === yest.getDate()
  ) {
    return `昨天 ${hh}:${mm}`;
  }
  const M = d.getMonth() + 1;
  const D = d.getDate();
  if (d.getFullYear() === now.getFullYear()) return `${M}月${D}日 ${hh}:${mm}`;
  return `${d.getFullYear()}年${M}月${D}日 ${hh}:${mm}`;
}

export function fmtFullTime(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtDuration(ms) {
  const sec = Math.max(1, Math.round((ms || 0) / 1000));
  if (sec < 60) return `${sec}"`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}'${String(s).padStart(2, '0')}"`;
}

export function fmtBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(2)} GB`;
}

export function stripSenderPrefix(text, sender) {
  if (!text) return '';
  if (sender && text.startsWith(sender + ':\n')) {
    return text.slice(sender.length + 2);
  }
  const idx = text.indexOf(':\n');
  if (idx > 0 && idx <= 64) {
    const head = text.slice(0, idx);
    if (/^[A-Za-z0-9_@.-]{4,64}$/.test(head)) {
      return text.slice(idx + 2);
    }
  }
  return text;
}

export function cleanPreview(text) {
  if (!text) return '';
  let s = stripSenderPrefix(String(text), '');
  if (s.startsWith('<?xml') || s.startsWith('<msg')) {
    const m = s.match(/<title>([^<]+)<\/title>/);
    if (m) return `[链接] ${m[1]}`;
    return '[卡片消息]';
  }
  return replaceWeChatEmojis(s.replace(/\s+/g, ' ').trim());
}

export function msgPlainSummary(m) {
  const t = m.msg_type;
  const media = m.media || {};
  if (t === 3) return '[图片]';
  if (t === 34) return `[语音 ${fmtDuration(media.duration_ms || 0)}]`;
  if (t === 43 || t === 62) return '[视频]';
  if (t === 47) return '[动画表情]';
  if (t === 48) return `[位置] ${media.label || ''}`;
  if (t === 42) return `[名片] ${media.nickname || ''}`;
  if (t === 49) {
    const at = String(media.app_type || '');
    if (at === '57') return media.title || '[引用消息]';
    if (at === '6') return `[文件] ${media.file_name || media.title || ''}`;
    if (at === '2000') return `[转账] ${media.title || ''}`;
    if (at === '2001' || at === '2003') return `[红包] ${media.title || ''}`;
    if (at === '19') return `[聊天记录] ${media.title || ''}`;
    return media.title || cleanPreview(m.content);
  }
  return cleanPreview(m.content);
}

export async function copyText(text) {
  const s = String(text || '');
  if (!s) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(s);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = s;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
