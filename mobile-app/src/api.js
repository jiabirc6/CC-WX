import { Capacitor } from '@capacitor/core';

const STORAGE_KEY_SERVER = 'wx_app_server_url'; // 兼容旧版本
const STORAGE_KEY_LAN = 'wx_app_lan_url';
const STORAGE_KEY_PUBLIC = 'wx_app_public_url';
const STORAGE_KEY_MODE = 'wx_app_route_mode'; // 'auto' | 'lan' | 'public'
const STORAGE_KEY_TOKEN = 'wx_app_access_token';
const STORAGE_KEY_USER = 'wx_app_session_user';
const STORAGE_KEY_LAST_USER = 'wx_app_last_username';
const STORAGE_KEY_REMEMBER = 'wx_app_remember_login';
const STORAGE_KEY_LAST_ROUTE = 'wx_app_last_route';

export const DEFAULT_LAN_URL = 'http://192.168.1.100:8765';
export const DEFAULT_PUBLIC_URL = 'https://wx.example.com';

const serverListeners = new Set();
const authListeners = new Set();

// 未勾选「记住登录」时仅保存在内存中，退出 App 自动失效
let memToken = '';
let memUser = '';

function cleanUrl(u) {
  return (u || '').trim().replace(/\/+$/, '');
}

export function isLanAddress(url) {
  const s = (url || '').trim();
  if (!s) return false;
  const hostPart = s.replace(/^https?:\/\//i, '').split('/')[0];
  return /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|127\.0\.0\.1|localhost|\[::1\])/i.test(hostPart);
}

export function normalizeServerInput(raw) {
  let s = cleanUrl(raw);
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) {
    s = (isLanAddress(s) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/i.test(s) ? 'http://' : 'https://') + s;
  }
  return cleanUrl(s);
}

export function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function hasLegacyInstall() {
  return Boolean(
    localStorage.getItem('wx_app_chats_cache') ||
      localStorage.getItem(STORAGE_KEY_SERVER) ||
      localStorage.getItem(STORAGE_KEY_LAN) ||
      localStorage.getItem(STORAGE_KEY_PUBLIC)
  );
}

export function getLanUrl() {
  const raw = localStorage.getItem(STORAGE_KEY_LAN);
  if (raw !== null) return cleanUrl(raw);
  const legacy = cleanUrl(localStorage.getItem(STORAGE_KEY_SERVER));
  if (legacy && isLanAddress(legacy)) return legacy;
  return hasLegacyInstall() ? DEFAULT_LAN_URL : '';
}

export function getPublicUrl() {
  const raw = localStorage.getItem(STORAGE_KEY_PUBLIC);
  if (raw !== null) return cleanUrl(raw);
  const legacy = cleanUrl(localStorage.getItem(STORAGE_KEY_SERVER));
  if (legacy && !isLanAddress(legacy)) return legacy;
  return hasLegacyInstall() ? DEFAULT_PUBLIC_URL : '';
}

export function getRouteMode() {
  const m = (localStorage.getItem(STORAGE_KEY_MODE) || 'auto').trim();
  return ['auto', 'lan', 'public'].includes(m) ? m : 'auto';
}

export function getAccessToken() {
  if (memToken) return memToken;
  return (localStorage.getItem(STORAGE_KEY_TOKEN) || '').trim();
}

export function getAuthUser() {
  if (memUser) return memUser;
  return (localStorage.getItem(STORAGE_KEY_USER) || '').trim();
}

export function getLastUsername() {
  return (localStorage.getItem(STORAGE_KEY_LAST_USER) || getAuthUser() || '').trim();
}

export function getRememberLogin() {
  const v = localStorage.getItem(STORAGE_KEY_REMEMBER);
  return v === null ? true : v === '1';
}

export function isAuthenticated() {
  // 浏览器访问 /m/ 已由后端 Cookie 登录门禁保护，直接放行
  if (!isNativeApp()) return true;
  return Boolean(getAccessToken() && getAuthUser());
}

let activeRoute = (() => {
  const m = getRouteMode();
  if (m === 'lan' || m === 'public') return m;
  const last = localStorage.getItem(STORAGE_KEY_LAST_ROUTE);
  if (last === 'public' && getPublicUrl()) return 'public';
  if (last === 'lan' && getLanUrl()) return 'lan';
  return getLanUrl() ? 'lan' : 'public';
})();

let lastProbeAt = 0;
let hasProbedOnce = false;
let probeInFlight = null;

function notifyServerChange() {
  const info = getNetworkConfig();
  serverListeners.forEach((fn) => {
    try {
      fn(info);
    } catch {
      // ignore
    }
  });
}

function notifyAuthChange(reason = '') {
  const state = {
    authenticated: isAuthenticated(),
    username: getAuthUser(),
    reason,
  };
  authListeners.forEach((fn) => {
    try {
      fn(state);
    } catch {
      // ignore
    }
  });
}

function setActiveRoute(next) {
  if (next !== 'lan' && next !== 'public') return;
  const changed = activeRoute !== next;
  activeRoute = next;
  try {
    localStorage.setItem(STORAGE_KEY_LAST_ROUTE, next);
  } catch {
    // ignore
  }
  if (changed) notifyServerChange();
}

export function onServerChange(fn) {
  serverListeners.add(fn);
  return () => serverListeners.delete(fn);
}

export function onAuthChange(fn) {
  authListeners.add(fn);
  return () => authListeners.delete(fn);
}

export function getServerUrl() {
  if (!isNativeApp() && typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    return window.location.origin;
  }
  const mode = getRouteMode();
  const lan = getLanUrl();
  const pub = getPublicUrl();
  if (mode === 'lan') return lan || pub || DEFAULT_LAN_URL;
  if (mode === 'public') return pub || lan || DEFAULT_PUBLIC_URL;
  if (activeRoute === 'public' && pub) return pub;
  if (activeRoute === 'lan' && lan) return lan;
  return lan || pub || DEFAULT_LAN_URL;
}

export function getNetworkConfig() {
  const lanUrl = getLanUrl();
  const publicUrl = getPublicUrl();
  const routeMode = getRouteMode();
  const accessToken = getAccessToken();
  const activeUrl = getServerUrl();
  const curRoute = !isNativeApp()
    ? isLanAddress(activeUrl)
      ? 'lan'
      : 'public'
    : activeRoute;
  return {
    lanUrl,
    publicUrl,
    routeMode,
    accessToken,
    activeRoute: curRoute,
    activeUrl,
    username: getAuthUser(),
  };
}

export function saveNetworkConfig({ lanUrl, publicUrl, routeMode, accessToken } = {}) {
  if (lanUrl !== undefined) {
    localStorage.setItem(STORAGE_KEY_LAN, cleanUrl(lanUrl));
    localStorage.removeItem(STORAGE_KEY_SERVER);
  }
  if (publicUrl !== undefined) {
    localStorage.setItem(STORAGE_KEY_PUBLIC, cleanUrl(publicUrl));
  }
  if (routeMode !== undefined && ['auto', 'lan', 'public'].includes(routeMode)) {
    localStorage.setItem(STORAGE_KEY_MODE, routeMode);
    if (routeMode === 'lan') activeRoute = 'lan';
    else if (routeMode === 'public') activeRoute = 'public';
  }
  if (accessToken !== undefined) {
    const t = String(accessToken || '').trim();
    if (getRememberLogin()) {
      memToken = '';
      if (t) localStorage.setItem(STORAGE_KEY_TOKEN, t);
      else localStorage.removeItem(STORAGE_KEY_TOKEN);
    } else {
      memToken = t;
    }
  }
  lastProbeAt = 0;
  hasProbedOnce = false;
  notifyServerChange();
  return getNetworkConfig();
}

export function setAuthSession({ token, username, remember = true }) {
  const t = String(token || '').trim();
  const u = String(username || '').trim();
  localStorage.setItem(STORAGE_KEY_REMEMBER, remember ? '1' : '0');
  if (u) localStorage.setItem(STORAGE_KEY_LAST_USER, u);
  if (remember) {
    memToken = '';
    memUser = '';
    if (t) localStorage.setItem(STORAGE_KEY_TOKEN, t);
    else localStorage.removeItem(STORAGE_KEY_TOKEN);
    if (u) localStorage.setItem(STORAGE_KEY_USER, u);
    else localStorage.removeItem(STORAGE_KEY_USER);
  } else {
    memToken = t;
    memUser = u;
    localStorage.removeItem(STORAGE_KEY_TOKEN);
    localStorage.removeItem(STORAGE_KEY_USER);
  }
  notifyServerChange();
  notifyAuthChange('login');
}

export function clearAuthSession(reason = 'logout') {
  memToken = '';
  memUser = '';
  localStorage.removeItem(STORAGE_KEY_TOKEN);
  localStorage.removeItem(STORAGE_KEY_USER);
  localStorage.removeItem('wx_app_chats_cache');
  notifyServerChange();
  notifyAuthChange(reason);
}

function buildUrl(base, path, withToken = true) {
  if (!path.startsWith('/')) path = '/' + path;
  let full = `${base}${path}`;
  if (withToken) {
    const tok = getAccessToken();
    if (tok && !/[?&]token=/.test(full)) {
      full += (full.includes('?') ? '&' : '?') + `token=${encodeURIComponent(tok)}`;
    }
  }
  return full;
}

export function apiUrl(path, { withToken = true } = {}) {
  return buildUrl(getServerUrl(), path, withToken);
}

export async function probeEndpoint(baseUrl, { timeoutMs = 2000, verifyToken = false, token } = {}) {
  const base = cleanUrl(baseUrl);
  if (!base) return { ok: false, status: 0, ms: 0, authError: false, error: '未配置地址' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const headers = {};
    const tok = token !== undefined ? String(token || '').trim() : getAccessToken();
    if (tok) headers['X-Access-Token'] = tok;
    if (verifyToken) headers['X-Verify-Token'] = '1';
    const res = await fetch(`${base}/api/status`, { headers, signal: ctrl.signal, cache: 'no-store' });
    const ms = Math.round(performance.now() - t0);
    if (res.status === 401) {
      return { ok: false, status: 401, ms, authError: true, error: '登录已失效，请重新登录' };
    }
    if (!res.ok) {
      return { ok: false, status: res.status, ms, authError: false, error: `HTTP ${res.status}` };
    }
    const data = await res.json().catch(() => null);
    return { ok: true, status: 200, ms, authError: false, error: '', data };
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    const isAbort = e?.name === 'AbortError' || String(e?.message || '').toLowerCase().includes('abort');
    return { ok: false, status: 0, ms, authError: false, error: isAbort ? '连接超时' : (e?.message || '无法连接') };
  } finally {
    clearTimeout(timer);
  }
}

export async function ensureBestRoute(force = false) {
  if (!isNativeApp()) return getServerUrl();
  const mode = getRouteMode();
  const lan = getLanUrl();
  const pub = getPublicUrl();
  if (mode === 'lan' || (lan && !pub)) {
    setActiveRoute('lan');
    hasProbedOnce = true;
    return getServerUrl();
  }
  if (mode === 'public' || (pub && !lan)) {
    setActiveRoute('public');
    hasProbedOnce = true;
    return getServerUrl();
  }

  const now = Date.now();
  if (!force && hasProbedOnce && now - lastProbeAt < 12000) {
    return getServerUrl();
  }
  if (probeInFlight) return probeInFlight;

  probeInFlight = (async () => {
    if (lan) {
      const rLan = await probeEndpoint(lan, { timeoutMs: 1500 });
      if (rLan.ok) {
        setActiveRoute('lan');
        hasProbedOnce = true;
        lastProbeAt = Date.now();
        return lan;
      }
    }
    if (pub) {
      const rPub = await probeEndpoint(pub, { timeoutMs: 5000 });
      if (rPub.ok || rPub.authError) {
        setActiveRoute('public');
        hasProbedOnce = true;
        lastProbeAt = Date.now();
        return pub;
      }
    }
    hasProbedOnce = true;
    lastProbeAt = Date.now();
    return getServerUrl();
  })().finally(() => {
    probeInFlight = null;
  });

  return probeInFlight;
}

async function rawFetchJson(base, path, { timeoutMs = 15000, headers, ...rest } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const reqHeaders = new Headers(headers || {});
  const tok = getAccessToken();
  if (tok && !reqHeaders.has('X-Access-Token')) {
    reqHeaders.set('X-Access-Token', tok);
  }
  try {
    const res = await fetch(buildUrl(base, path, false), {
      ...rest,
      headers: reqHeaders,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j?.detail) detail = j.detail;
      } catch {
        // ignore
      }
      const err = new Error(detail);
      err.isHttp = true;
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } catch (e) {
    if (e?.isHttp) throw e;
    const isAbort = e?.name === 'AbortError' || String(e?.message || '').toLowerCase().includes('abort');
    const err = new Error(isAbort ? '连接超时，请检查网络或服务器地址' : (e?.message || '网络连接失败'));
    err.isNetwork = true;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function loginWithCredentials({ primaryUrl, backupUrl = '', username, password, remember = true }) {
  const p = normalizeServerInput(primaryUrl);
  const b = normalizeServerInput(backupUrl);
  if (!p) throw new Error('请输入服务器地址');
  if (!username.trim()) throw new Error('请输入登录账号');
  if (!password) throw new Error('请输入登录密码');

  // 将主/备地址智能归类到内网与公网槽位
  let lanUrl = '';
  let publicUrl = '';
  let routeMode = 'auto';

  const urls = [p, b].filter(Boolean);
  for (const u of urls) {
    if (isLanAddress(u) && !lanUrl) lanUrl = u;
    else if (!isLanAddress(u) && !publicUrl) publicUrl = u;
  }
  if (!lanUrl && !publicUrl) {
    publicUrl = p;
  } else if (urls.length === 2 && (!lanUrl || !publicUrl)) {
    // 两个同类型地址时保留主备关系
    if (!lanUrl) lanUrl = b;
    if (!publicUrl) publicUrl = b;
  }

  if (lanUrl && publicUrl) routeMode = 'auto';
  else if (lanUrl) routeMode = 'lan';
  else routeMode = 'public';

  // 优先尝试内网（2.5s 快检），不通再试公网（8s）
  const candidates = [];
  if (lanUrl && publicUrl) {
    candidates.push({ url: lanUrl, route: 'lan', timeoutMs: 2500 });
    candidates.push({ url: publicUrl, route: 'public', timeoutMs: 9000 });
  } else if (lanUrl) {
    candidates.push({ url: lanUrl, route: 'lan', timeoutMs: 7000 });
  } else {
    candidates.push({ url: publicUrl, route: 'public', timeoutMs: 9000 });
  }

  let lastErr = null;
  for (const c of candidates) {
    try {
      const res = await rawFetchJson(c.url, '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
          device: isNativeApp() ? 'Android App' : 'Web Browser',
        }),
        timeoutMs: c.timeoutMs,
      });
      saveNetworkConfig({ lanUrl, publicUrl, routeMode });
      setActiveRoute(c.route);
      hasProbedOnce = true;
      lastProbeAt = Date.now();
      setAuthSession({
        token: res.token,
        username: res.username || username.trim(),
        remember,
      });
      return { ...res, activeRoute: c.route, activeUrl: c.url };
    } catch (e) {
      // 账号密码错误 / 限流直接抛出，不要重复撞另一个地址
      if (e?.isHttp && (e.status === 401 || e.status === 429 || e.status === 400)) {
        throw e;
      }
      lastErr = e;
    }
  }
  throw lastErr || new Error('无法连接服务器，请检查地址与网络');
}

export async function logoutSession() {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST', timeoutMs: 4000 });
  } catch {
    // 即使离线也允许本地退出
  }
  clearAuthSession('logout');
  if (!isNativeApp()) {
    window.location.reload();
  }
}

export async function apiFetch(path, options = {}) {
  if (isNativeApp() && getRouteMode() === 'auto' && !hasProbedOnce) {
    await ensureBestRoute(false);
  }

  const primaryRoute = activeRoute;
  const primaryBase = getServerUrl();
  const canFallback = isNativeApp() && getRouteMode() === 'auto';
  const fallbackRoute = primaryRoute === 'lan' ? 'public' : 'lan';
  const fallbackBase = fallbackRoute === 'public' ? getPublicUrl() : getLanUrl();
  const hasFallback = Boolean(canFallback && fallbackBase && fallbackBase !== primaryBase);

  const reqTimeout = options.timeoutMs || 15000;
  // 仅对常规短请求启用 4.5s 快切，避免 AI 长推理接口在正常内网下被误判超时
  const firstTimeout =
    hasFallback && primaryRoute === 'lan' && reqTimeout <= 15000
      ? Math.min(reqTimeout, 4500)
      : reqTimeout;

  try {
    return await rawFetchJson(primaryBase, path, { ...options, timeoutMs: firstTimeout });
  } catch (e) {
    if (e?.isHttp && e.status === 401 && path !== '/api/auth/login' && isNativeApp()) {
      clearAuthSession('expired');
      throw new Error('登录已失效，请重新登录');
    }
    if (e?.isNetwork && hasFallback) {
      try {
        const result = await rawFetchJson(fallbackBase, path, options);
        setActiveRoute(fallbackRoute);
        lastProbeAt = Date.now();
        return result;
      } catch (e2) {
        if (e2?.isHttp) {
          setActiveRoute(fallbackRoute);
          if (e2.status === 401 && path !== '/api/auth/login' && isNativeApp()) {
            clearAuthSession('expired');
            throw new Error('登录已失效，请重新登录');
          }
          throw e2;
        }
        throw e2;
      }
    }
    throw e;
  }
}

export const api = {
  status: () => apiFetch('/api/status', { timeoutMs: 6000 }),
  authMe: () => apiFetch('/api/auth/me', { timeoutMs: 6000 }),
  changePassword: (oldPassword, newPassword, newUsername = '') =>
    apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        old_password: oldPassword,
        new_password: newPassword,
        new_username: newUsername,
      }),
      timeoutMs: 8000,
    }),
  chats: (q = '', limit = 500) =>
    apiFetch(`/api/chats?limit=${limit}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
  chat: (wxid) => apiFetch(`/api/chat/${encodeURIComponent(wxid)}`),
  messages: (chat, { before = 0, around = 0, limit = 50 } = {}) => {
    const qs = new URLSearchParams({ chat, limit: String(limit) });
    if (around) qs.set('around', String(around));
    else if (before) qs.set('before', String(before));
    return apiFetch(`/api/messages?${qs.toString()}`);
  },
  messagesAfter: (chat, after, limit = 50) => {
    const qs = new URLSearchParams({ chat, after: String(after), limit: String(limit) });
    return apiFetch(`/api/messages/after?${qs.toString()}`);
  },
  messageDays: (chat, limit = 600) =>
    apiFetch(`/api/message-days?chat=${encodeURIComponent(chat)}&limit=${limit}`),
  chatSearch: (chat, { q = '', kinds = '', dateFrom = 0, dateTo = 0, limit = 120, offset = 0 } = {}) => {
    const qs = new URLSearchParams({ chat, limit: String(limit), offset: String(offset) });
    if (q) qs.set('q', q);
    if (kinds) qs.set('kinds', kinds);
    if (dateFrom) qs.set('date_from', String(dateFrom));
    if (dateTo) qs.set('date_to', String(dateTo));
    return apiFetch(`/api/chat-search?${qs.toString()}`);
  },
  contacts: (q = '', kind = '') => {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (kind) qs.set('kind', kind);
    return apiFetch(`/api/app/contacts?${qs.toString()}`);
  },
  globalSearch: (q, limit = 50) =>
    apiFetch(`/api/search?q=${encodeURIComponent(q)}&limit=${limit}`),
  statsYears: () => apiFetch('/api/stats/years'),
  statsOverview: (year = 0) => apiFetch(`/api/stats/overview${year ? `?year=${year}` : ''}`),
  statsChat: (chat, year = 0) =>
    apiFetch(`/api/stats/chat?chat=${encodeURIComponent(chat)}${year ? `&year=${year}` : ''}`),
  syncStatus: () => apiFetch('/api/sync/status', { timeoutMs: 8000 }),
  syncRequest: (mode = 'pc', includeMedia = true) =>
    apiFetch('/api/sync/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, include_media: includeMedia }),
    }),
  syncCancel: () => apiFetch('/api/sync/cancel', { method: 'POST' }),
  getPrefs: () => apiFetch('/api/app/prefs'),
  setPrefs: (patch) =>
    apiFetch('/api/app/prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  getExcluded: () => apiFetch('/api/app/excluded'),
  toggleExcluded: (wxid, name, hidden) =>
    apiFetch('/api/app/excluded', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wxid, name, hidden }),
    }),
  appVersion: () => apiFetch('/api/app/version', { timeoutMs: 8000 }),

  // AI 能力与模型配置
  aiConfig: () => apiFetch('/api/ai/config', { timeoutMs: 8000 }),
  setAiConfig: (cfg) =>
    apiFetch('/api/ai/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cfg),
      timeoutMs: 10000,
    }),
  aiModels: () => apiFetch('/api/ai/models', { timeoutMs: 12000 }),
  aiTest: () => apiFetch('/api/ai/test', { method: 'POST', timeoutMs: 25000 }),
  aiAsk: (body) =>
    apiFetch('/api/ai/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      timeoutMs: 65000,
    }),
  aiGroupDigest: (body) =>
    apiFetch('/api/ai/group-digest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      timeoutMs: 70000,
    }),
  memoryCapsule: (chat, year = 0) =>
    apiFetch(`/api/ai/memory-capsule?chat=${encodeURIComponent(chat)}${year ? `&year=${year}` : ''}`, {
      timeoutMs: 30000,
    }),
  memoryCapsuleStory: (chat, year = 0) =>
    apiFetch('/api/ai/memory-capsule/story', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat, year }),
      timeoutMs: 65000,
    }),
  selfMirror: (year = 0) =>
    apiFetch(`/api/ai/self-mirror${year ? `?year=${year}` : ''}`, { timeoutMs: 30000 }),
  selfReflect: (year = 0) =>
    apiFetch('/api/ai/self-reflect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year }),
      timeoutMs: 65000,
    }),
  replyDraft: (body) =>
    apiFetch('/api/ai/reply-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      timeoutMs: 60000,
    }),

  // v2.0.0: 富消息详情、Obsidian 导出、朋友圈归档
  messageDetail: (msgId) => apiFetch(`/api/messages/${msgId}/detail`, { timeoutMs: 12000 }),
  exportObsidian: (chat, { limit = 600, redact = 1 } = {}) =>
    apiFetch(
      `/api/export/obsidian?chat=${encodeURIComponent(chat)}&limit=${limit}&redact=${redact ? 1 : 0}&download=0`,
      { timeoutMs: 25000 }
    ),
  moments: ({ limit = 25, offset = 0, q = '', author = '', onlyMe = 0 } = {}) => {
    const qs = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
      only_me: onlyMe ? '1' : '0',
    });
    if (q) qs.set('q', q);
    if (author) qs.set('author', author);
    return apiFetch(`/api/moments?${qs.toString()}`, { timeoutMs: 15000 });
  },
  momentsAuthors: () => apiFetch('/api/moments/authors', { timeoutMs: 10000 }),

  // v2.1.0: TinyASR 本地语音识别 & 录音采集分析
  asrStatus: () => apiFetch('/api/asr/status', { timeoutMs: 8000 }),
  setAsrConfig: (patch) =>
    apiFetch('/api/asr/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
      timeoutMs: 10000,
    }),
  voiceTranscriptCache: (msgIds = []) =>
    apiFetch('/api/asr/voice/batch-cache', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ msg_ids: msgIds }),
      timeoutMs: 10000,
    }),
  transcribeVoice: (msgId, { lang = '', force = 0 } = {}) => {
    const qs = new URLSearchParams();
    if (lang) qs.set('lang', lang);
    if (force) qs.set('force', '1');
    const q = qs.toString();
    return apiFetch(`/api/asr/voice/${msgId}${q ? `?${q}` : ''}`, {
      method: 'POST',
      timeoutMs: 90000,
    });
  },
  recorderList: ({ q = '', category = '', limit = 50, offset = 0 } = {}) => {
    const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (q) qs.set('q', q);
    if (category) qs.set('category', category);
    return apiFetch(`/api/recorder/list?${qs.toString()}`, { timeoutMs: 15000 });
  },
  recorderDetail: (id) => apiFetch(`/api/recorder/${encodeURIComponent(id)}`, { timeoutMs: 15000 }),
  recorderUploadFile: (file, { title = '', category = 'meeting', lang = 'zh', autoAnalyze = 1 } = {}) => {
    const fd = new FormData();
    fd.append('file', file, file.name || `audio_${Date.now()}.m4a`);
    fd.append('title', title);
    fd.append('category', category);
    fd.append('lang', lang);
    fd.append('duration_sec', '0');
    fd.append('auto_analyze', autoAnalyze ? '1' : '0');
    return apiFetch('/api/recorder/upload', {
      method: 'POST',
      body: fd,
      timeoutMs: 180000,
    });
  },
  recorderAnalyze: (id, body = {}) =>
    apiFetch(`/api/recorder/${encodeURIComponent(id)}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      timeoutMs: 120000,
    }),
  recorderUpdate: (id, patch) =>
    apiFetch(`/api/recorder/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
      timeoutMs: 15000,
    }),
  recorderDelete: (id) =>
    apiFetch(`/api/recorder/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      timeoutMs: 15000,
    }),
  recorderExportObsidian: (id, redact = 1) =>
    apiFetch(`/api/recorder/${encodeURIComponent(id)}/export-obsidian?redact=${redact ? 1 : 0}`, {
      timeoutMs: 15000,
    }),
};

export function momentMediaUrl(m, full = false) {
  if (!m) return '';
  const u = full ? m.url || m.thumb : m.thumb || m.url;
  if (!u) return '';
  const key = full ? m.url_key || m.thumb_key : m.thumb_key || m.url_key;
  const tok = full ? m.url_token || m.thumb_token : m.thumb_token || m.url_token;
  const enc = full ? m.url_enc || m.thumb_enc : m.thumb_enc || m.url_enc;
  const qs = new URLSearchParams({ url: u });
  if (key) qs.set('key', key);
  if (tok) qs.set('token', tok);
  if (enc) qs.set('enc_idx', enc);
  if (m.kind === 'video' && full) qs.set('is_video', '1');
  return apiUrl(`/api/moments/media?${qs.toString()}`);
}
