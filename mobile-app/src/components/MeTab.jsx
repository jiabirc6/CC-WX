import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  Info,
  KeyRound,
  Laptop,
  LogOut,
  Mic,
  Moon,
  Plug,
  RefreshCw,
  RotateCcw,
  Server,
  Sparkles,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  api,
  apiUrl,
  DEFAULT_LAN_URL,
  DEFAULT_PUBLIC_URL,
  ensureBestRoute,
  getAuthUser,
  getNetworkConfig,
  getRememberLogin,
  getServerUrl,
  isNativeApp,
  normalizeServerInput,
  probeEndpoint,
  saveNetworkConfig,
  setAuthSession,
} from '../api';
import {
  applyHotUpdate,
  BUILT_WEB_VERSION,
  compareVersions,
  getLocalUpdateInfo,
  resetHotUpdate,
} from '../hotUpdater';
import { copyText, fmtBytes, fmtFullTime } from '../utils';
import Avatar from './Avatar';

export default function MeTab({
  statusInfo,
  syncInfo,
  netCfg,
  theme,
  aboutOpen,
  onSetAboutOpen,
  aiConfigOpen,
  onSetAiConfigOpen,
  aiCfg,
  onAiCfgUpdated,
  asrCfg,
  onAsrCfgUpdated,
  onChangeTheme,
  onStartSync,
  onCancelSync,
  onServerChanged,
  onLogout,
  onToast,
}) {
  const [includeMedia, setIncludeMedia] = useState(true);
  const [showLogs, setShowLogs] = useState(false);
  const [editingServer, setEditingServer] = useState(false);
  const initNet = netCfg || getNetworkConfig();
  const [lanDraft, setLanDraft] = useState(initNet.lanUrl);
  const [pubDraft, setPubDraft] = useState(initNet.publicUrl);
  const [modeDraft, setModeDraft] = useState(initNet.routeMode);
  const [probeResult, setProbeResult] = useState(null);
  const [testing, setTesting] = useState(false);

  // 修改密码状态
  const [editingPwd, setEditingPwd] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [newPwd2, setNewPwd2] = useState('');
  const [showPwdInput, setShowPwdInput] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [showMcp, setShowMcp] = useState(false);
  const [showAsrPanel, setShowAsrPanel] = useState(false);
  const [asrSaving, setAsrSaving] = useState(false);

  const handleToggleAsr = async () => {
    if (asrSaving) return;
    const next = !asrCfg?.enabled;
    setAsrSaving(true);
    try {
      const res = await api.setAsrConfig({ enabled: next });
      onAsrCfgUpdated?.(res);
      onToast(next ? '已开启录音采集与语音转文字（TinyASR）' : '已关闭并释放服务器语音模型内存');
    } catch (e) {
      onToast(`切换失败：${e.message}`);
    } finally {
      setAsrSaving(false);
    }
  };

  const handleChangeAsrLang = async (langCode) => {
    if (asrSaving) return;
    setAsrSaving(true);
    try {
      const res = await api.setAsrConfig({ lang: langCode });
      onAsrCfgUpdated?.(res);
      onToast('默认识别语种已更新');
    } catch (e) {
      onToast(`设置失败：${e.message}`);
    } finally {
      setAsrSaving(false);
    }
  };

  // AI 模型配置状态
  const [aiBaseUrl, setAiBaseUrl] = useState(aiCfg?.base_url || 'http://127.0.0.1:8000/v1');
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiModel, setAiModel] = useState(aiCfg?.model || '');
  const [aiModels, setAiModels] = useState([]);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiFetchingModels, setAiFetchingModels] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState('');

  useEffect(() => {
    if (aiCfg) {
      setAiBaseUrl(aiCfg.base_url || 'http://127.0.0.1:8000/v1');
      setAiModel(aiCfg.model || '');
    }
  }, [aiCfg]);

  const handleSaveAiConfig = async (silent = false) => {
    setAiSaving(true);
    try {
      const payload = {
        base_url: aiBaseUrl.trim(),
        model: aiModel.trim(),
      };
      if (aiApiKey.trim()) payload.api_key = aiApiKey.trim();
      const res = await api.setAiConfig(payload);
      setAiApiKey('');
      onAiCfgUpdated?.(res);
      if (!silent) onToast('AI 模型配置已保存到 NAS');
      return res;
    } catch (e) {
      onToast(`保存失败：${e.message}`);
      return null;
    } finally {
      setAiSaving(false);
    }
  };

  const handleFetchAiModels = async () => {
    setAiFetchingModels(true);
    try {
      await handleSaveAiConfig(true);
      const res = await api.aiModels();
      const list = res.models || [];
      setAiModels(list);
      onToast(list.length > 0 ? `已拉取 ${list.length} 个可用模型` : '接口未返回模型列表');
    } catch (e) {
      onToast(e.message || '拉取模型列表失败');
    } finally {
      setAiFetchingModels(false);
    }
  };

  const handleTestAi = async () => {
    setAiTesting(true);
    setAiTestMsg('');
    try {
      await handleSaveAiConfig(true);
      const res = await api.aiTest();
      const msg = `连通正常（${res.ms}ms）：${res.reply || 'OK'}`;
      setAiTestMsg(msg);
      onToast(msg);
    } catch (e) {
      setAiTestMsg(`测试失败：${e.message}`);
      onToast(`测试失败：${e.message}`);
    } finally {
      setAiTesting(false);
    }
  };

  // 关于与版本热更新状态
  const [localInfo, setLocalInfo] = useState(null);
  const [remoteVer, setRemoteVer] = useState(null);
  const [checkingVer, setCheckingVer] = useState(false);
  const [updatingOta, setUpdatingOta] = useState(false);

  const pc = syncInfo?.pc_agent || {};
  const job = syncInfo?.job || {};
  const lastSync = syncInfo?.last_sync || {};
  const isRunning = ['waiting_pc', 'pc_scanning', 'pc_uploading', 'importing'].includes(job.state);

  const checkVersion = async (silent = false) => {
    setCheckingVer(true);
    try {
      const [loc, rem] = await Promise.all([getLocalUpdateInfo(), api.appVersion()]);
      setLocalInfo(loc);
      setRemoteVer(rem);
      if (!silent) {
        const hasWeb = rem?.web_version && compareVersions(rem.web_version, loc.webVersion) > 0;
        const hasApk = rem?.app_version_code && rem.app_version_code > loc.nativeVersionCode;
        if (hasWeb || hasApk) {
          onToast(`发现新版本 v${rem.web_version || rem.app_version}`);
        } else {
          onToast('当前已是最新版本');
        }
      }
    } catch (e) {
      if (!silent) onToast(`检查更新失败：${e.message}`);
    } finally {
      setCheckingVer(false);
    }
  };

  useEffect(() => {
    checkVersion(true);
  }, []);

  const hasWebUpdate = Boolean(
    remoteVer?.web_bundle_ready &&
      remoteVer?.web_version &&
      compareVersions(remoteVer.web_version, localInfo?.webVersion || BUILT_WEB_VERSION) > 0
  );
  const hasApkUpdate = Boolean(
    isNativeApp() &&
      remoteVer?.apk_ready &&
      remoteVer?.app_version_code &&
      localInfo?.nativeVersionCode &&
      remoteVer.app_version_code > localInfo.nativeVersionCode
  );
  const hasAnyUpdate = hasWebUpdate || hasApkUpdate;

  const handleHotUpdate = async () => {
    if (!remoteVer?.web_bundle_url) return;
    setUpdatingOta(true);
    try {
      const url = apiUrl(`${remoteVer.web_bundle_url}?v=${encodeURIComponent(remoteVer.web_version || Date.now())}`);
      onToast('正在下载热更新包，完成后自动重载...');
      await applyHotUpdate(url, remoteVer.web_version || '');
    } catch (e) {
      setUpdatingOta(false);
      onToast(e.message || '热更新失败');
    }
  };

  const handleResetBuiltin = async () => {
    try {
      onToast('正在恢复内置初始版本...');
      await resetHotUpdate();
    } catch (e) {
      onToast(`恢复失败：${e.message}`);
    }
  };

  const handleSaveServer = async () => {
    const cleanLan = lanDraft.trim() ? normalizeServerInput(lanDraft) : '';
    const cleanPub = pubDraft.trim() ? normalizeServerInput(pubDraft) : '';
    setLanDraft(cleanLan);
    setPubDraft(cleanPub);
    saveNetworkConfig({
      lanUrl: cleanLan,
      publicUrl: cleanPub,
      routeMode: modeDraft,
    });
    setTesting(true);
    setProbeResult(null);
    try {
      const [rLan, rPub] = await Promise.all([
        cleanLan ? probeEndpoint(cleanLan, { timeoutMs: 2200 }) : Promise.resolve(null),
        cleanPub ? probeEndpoint(cleanPub, { timeoutMs: 6500, verifyToken: true }) : Promise.resolve(null),
      ]);
      setProbeResult({ lan: rLan, pub: rPub });
      await ensureBestRoute(true);
      const anyOk = Boolean(rLan?.ok || rPub?.ok);
      if (anyOk) {
        const parts = [];
        if (rLan?.ok) parts.push(`内网 ${rLan.ms}ms`);
        if (rPub?.ok) parts.push(`公网 ${rPub.ms}ms`);
        onToast(`线路已保存（${parts.join(' · ')}）`);
        onServerChanged();
        checkVersion(true);
      } else if (rPub?.authError) {
        onToast('公网会话已失效，请退出后重新登录');
      } else {
        onToast('当前线路未连通，请检查网络或地址');
      }
    } catch (e) {
      onToast(`测速失败：${e.message}`);
    } finally {
      setTesting(false);
    }
  };

  const handleChangePassword = async () => {
    if (!oldPwd || !newPwd) {
      onToast('请填写当前密码和新密码');
      return;
    }
    if (newPwd.length < 6) {
      onToast('新密码长度至少 6 位');
      return;
    }
    if (newPwd !== newPwd2) {
      onToast('两次输入的新密码不一致');
      return;
    }
    setSavingPwd(true);
    try {
      const res = await api.changePassword(oldPwd, newPwd);
      if (res?.token) {
        setAuthSession({
          token: res.token,
          username: res.username || getAuthUser(),
          remember: getRememberLogin(),
        });
      }
      setOldPwd('');
      setNewPwd('');
      setNewPwd2('');
      setEditingPwd(false);
      onToast('登录密码已更新，其它设备需重新登录');
    } catch (e) {
      onToast(e.message || '修改密码失败');
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <>
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left">
            <span className="wx-header-title">我</span>
          </div>
        </div>
      </header>

      <div className="wx-body">
        {/* 顶部 Liquid Glass 个人数据卡片 */}
        <div className="hero-card">
          <div className="hero-top">
            <Avatar
              wxid="__me__"
              name="我"
              size="lg"
              style={{ background: 'linear-gradient(145deg, #16D66E, #06AD56)' }}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em' }}>
                {getAuthUser() || '我的微信记录'}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-2)', marginTop: 4 }}>
                {getServerUrl().replace(/^https?:\/\//, '')}
              </div>
              {syncInfo?.latest_msg_time > 0 && (
                <div className="tnum" style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 3 }}>
                  最新记录：{fmtFullTime(syncInfo.latest_msg_time)}
                </div>
              )}
            </div>
          </div>
          <div className="hero-metrics">
            <div className="hero-metric">
              <div className="hero-metric-val">{(statusInfo?.messages || 0).toLocaleString()}</div>
              <div className="hero-metric-lbl">总消息</div>
            </div>
            <div className="hero-metric">
              <div className="hero-metric-val">{(statusInfo?.chats || 0).toLocaleString()}</div>
              <div className="hero-metric-lbl">会话数</div>
            </div>
            <div className="hero-metric">
              <div className="hero-metric-val" style={{ color: pc.online ? 'var(--accent)' : 'var(--ink-3)' }}>
                {pc.online ? '在线' : '离线'}
              </div>
              <div className="hero-metric-lbl">电脑助手</div>
            </div>
          </div>
        </div>

        {/* 核心：一键更新同步卡片 */}
        <div className="sync-card">
          <div className="sync-card-head">
            <div className="sync-card-title">
              <RefreshCw size={18} color="#07C160" className={isRunning ? 'spin' : ''} />
              一键更新聊天记录
            </div>
            <span className={`status-pill ${pc.online ? 'online' : ''}`}>
              <span className="status-dot" />
              {pc.online ? `电脑在线 (${pc.host || 'PC'})` : '电脑助手离线'}
            </span>
          </div>

          <div style={{ fontSize: 12.5, color: 'var(--wx-text-2)', lineHeight: 1.5, marginBottom: 10 }}>
            自动从 Windows 电脑增量同步上次至今的新聊天记录至飞牛 NAS，并增量入库。
          </div>

          <div className="switch-row">
            <span>同时同步新增图片 / 视频 / 文件</span>
            <button
              className={`wx-switch ${includeMedia ? 'on' : ''}`}
              onClick={() => setIncludeMedia((v) => !v)}
              disabled={isRunning}
            />
          </div>

          {!isRunning ? (
            <button
              className="wx-btn primary"
              style={{ marginTop: 6 }}
              onClick={() => onStartSync('pc', includeMedia)}
            >
              <Laptop size={18} />
              一键同步电脑新记录
            </button>
          ) : (
            <div style={{ marginTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: 'var(--wx-green)', fontWeight: 500 }}>{job.detail || '同步中...'}</span>
                <span>{job.progress || 0}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${job.progress || 5}%` }} />
              </div>
              {job.files_total > 0 && (
                <div style={{ fontSize: 12, color: 'var(--wx-text-2)', marginBottom: 8 }}>
                  文件进度：{job.files_done}/{job.files_total} · 已传 {fmtBytes(job.bytes_uploaded)}
                </div>
              )}
              {job.state !== 'importing' && (
                <button className="wx-btn danger" style={{ marginTop: 6 }} onClick={onCancelSync}>
                  取消同步
                </button>
              )}
            </div>
          )}

          {job.state === 'done' && job.detail && (
            <div
              style={{
                marginTop: 10,
                padding: '8px 10px',
                borderRadius: 6,
                background: 'rgba(7,193,96,0.12)',
                color: 'var(--wx-green)',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <CheckCircle2 size={16} />
              <span>{job.detail}</span>
            </div>
          )}

          {job.state === 'error' && job.error && (
            <div
              style={{
                marginTop: 10,
                padding: '8px 10px',
                borderRadius: 6,
                background: 'rgba(250,81,81,0.12)',
                color: 'var(--wx-danger)',
                fontSize: 12.5,
              }}
            >
              {job.error}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
            <button
              className="wx-btn secondary"
              disabled={isRunning}
              onClick={() => onStartSync('nas', false)}
            >
              <HardDrive size={15} /> 仅导入 NAS 数据
            </button>
            <button
              className="wx-btn secondary"
              onClick={() => window.open(apiUrl('/api/sync/agent/download'), '_blank')}
            >
              <Download size={15} /> 下载电脑助手
            </button>
          </div>

          {lastSync.time > 0 && (
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--wx-text-3)', display: 'flex', justifyContent: 'space-between' }}>
              <span>上次同步：{fmtFullTime(lastSync.time)}</span>
              <span>新增 {(lastSync.new_messages || 0).toLocaleString()} 条</span>
            </div>
          )}

          {(job.logs || []).length > 0 && (
            <div style={{ marginTop: 8 }}>
              <button
                style={{ border: 'none', background: 'transparent', color: 'var(--wx-link)', fontSize: 12, padding: 0 }}
                onClick={() => setShowLogs((v) => !v)}
              >
                {showLogs ? '收起同步日志 ▲' : `查看同步日志 (${job.logs.length}) ▼`}
              </button>
              {showLogs && (
                <div className="sync-logs">
                  {job.logs.map((l, i) => (
                    <div key={i}>{l}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 设置与外观（Liquid Glass 分段切换器） */}
        <div className="wx-group">
          <div className="wx-cell" onClick={() => setEditingServer((v) => !v)}>
            <span className={`wx-cell-icon ${(netCfg?.activeRoute || 'lan') === 'public' ? 'tone-purple' : 'tone-blue'}`}>
              {(netCfg?.activeRoute || 'lan') === 'public' ? <Globe size={15} /> : <Server size={15} />}
            </span>
            <span className="wx-cell-title">服务器与公网线路</span>
            <span className="wx-cell-value" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  fontSize: 11,
                  padding: '2px 7px',
                  borderRadius: 999,
                  fontWeight: 600,
                  background: (netCfg?.activeRoute || 'lan') === 'public' ? 'rgba(59,130,246,0.14)' : 'var(--accent-soft)',
                  color: (netCfg?.activeRoute || 'lan') === 'public' ? '#3B82F6' : 'var(--accent)',
                }}
              >
                {(netCfg?.activeRoute || 'lan') === 'public' ? 'CF 公网' : '内网直连'}
              </span>
            </span>
          </div>

          {editingServer && (
            <div style={{ padding: '14px 16px', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: 12, color: 'var(--ink-2)', marginBottom: 6 }}>
                线路模式（推荐自动：在家/开梯子走内网，出门自动切 CF）
              </div>
              <div className="seg-control" style={{ marginBottom: 12 }}>
                {[
                  { key: 'auto', label: '自动切换' },
                  { key: 'lan', label: '仅内网' },
                  { key: 'public', label: '仅 CF 公网' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className={`seg-btn ${modeDraft === opt.key ? 'active' : ''}`}
                    onClick={() => setModeDraft(opt.key)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="ai-sublabel">内网地址（家里 WiFi / Clash 回家）</div>
              <input
                className="ai-input"
                style={{ marginBottom: 10 }}
                value={lanDraft}
                onChange={(e) => setLanDraft(e.target.value)}
                placeholder={DEFAULT_LAN_URL}
              />

              <div className="ai-sublabel">公网地址（免梯子 5G 直连，如 CF 域名）</div>
              <input
                className="ai-input"
                style={{ marginBottom: 10 }}
                value={pubDraft}
                onChange={(e) => setPubDraft(e.target.value)}
                placeholder={DEFAULT_PUBLIC_URL}
              />

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="wx-btn primary"
                  style={{ height: 40, fontSize: 13.5 }}
                  disabled={testing}
                  onClick={handleSaveServer}
                >
                  <Wifi size={15} /> {testing ? '双线测速中...' : '保存并双线测速'}
                </button>
                <button
                  type="button"
                  className="wx-btn secondary"
                  style={{ width: 92, height: 40 }}
                  onClick={() => {
                    setLanDraft(DEFAULT_LAN_URL);
                    setPubDraft(DEFAULT_PUBLIC_URL);
                    setModeDraft('auto');
                  }}
                >
                  恢复默认
                </button>
              </div>

              {probeResult && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '9px 11px',
                    borderRadius: 12,
                    background: 'var(--bg-solid)',
                    border: '0.5px solid var(--glass-border)',
                    fontSize: 12.5,
                    lineHeight: 1.7,
                  }}
                >
                  {probeResult.lan && (
                    <div>
                      内网直连：{' '}
                      <strong style={{ color: probeResult.lan.ok ? 'var(--accent)' : 'var(--ink-3)' }}>
                        {probeResult.lan.ok ? `已连通 (${probeResult.lan.ms}ms)` : probeResult.lan.error}
                      </strong>
                    </div>
                  )}
                  {probeResult.pub && (
                    <div>
                      CF 公网：{' '}
                      <strong
                        style={{
                          color: probeResult.pub.ok
                            ? '#3B82F6'
                            : probeResult.pub.authError
                              ? 'var(--danger)'
                              : 'var(--ink-3)',
                        }}
                      >
                        {probeResult.pub.ok
                          ? `已连通 · 口令通过 (${probeResult.pub.ms}ms)`
                          : probeResult.pub.error}
                      </strong>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="wx-cell" style={{ cursor: 'default', flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="wx-cell-icon tone-slate"><Moon size={15} /></span>
              <span className="wx-cell-title">外观模式</span>
            </div>
            <div className="seg-control">
              {[
                { key: 'system', label: '跟随系统' },
                { key: 'light', label: '浅色玻璃' },
                { key: 'dark', label: '深邃黑曜' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  className={`seg-btn ${theme === opt.key ? 'active' : ''}`}
                  onClick={() => onChangeTheme(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div
            className="wx-cell"
            onClick={() => {
              localStorage.removeItem('wx_app_chats_cache');
              onToast('已清理本地会话缓存');
            }}
          >
            <span className="wx-cell-icon tone-amber"><Trash2 size={15} /></span>
            <span className="wx-cell-title">清理本地缓存</span>
            <span className="wx-cell-value">释放空间</span>
          </div>
        </div>

        {/* 关于与版本更新 / AI 模型配置 */}
        <div className="wx-group">
          <div
            className="wx-cell"
            onClick={() => onSetAiConfigOpen(true)}
          >
            <span className="wx-cell-icon tone-purple"><Bot size={16} /></span>
            <span className="wx-cell-title">AI 模型配置</span>
            <span className="wx-cell-value">
              {aiCfg?.configured ? aiCfg.model : '未配置'}
            </span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
          <div className="wx-cell" onClick={() => setShowAsrPanel((v) => !v)}>
            <span className="wx-cell-icon tone-green"><Mic size={16} /></span>
            <span className="wx-cell-title">录音采集与语音转文字</span>
            <span
              className="wx-cell-value"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleAsr();
              }}
            >
              <button
                type="button"
                className={`wx-switch ${asrCfg?.enabled ? 'on' : ''}`}
                disabled={asrSaving}
                aria-label="切换 TinyASR 语音功能开关"
              />
            </span>
          </div>
          {showAsrPanel && (
            <div style={{ padding: '12px 16px', background: 'var(--bg-subtle)', fontSize: 12.5, lineHeight: 1.65 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ color: 'var(--ink-2)' }}>
                  本地 TinyASR 引擎：
                  <strong style={{ color: asrCfg?.engine_ready ? 'var(--accent)' : 'var(--danger)' }}>
                    {asrCfg?.engine_ready ? '飞牛 NAS 已就绪' : '未就绪'}
                  </strong>
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                  录音 {asrCfg?.recordings_count || 0} · 语音缓存 {asrCfg?.transcripts_count || 0}
                </span>
              </div>
              <div style={{ color: 'var(--ink-2)', marginBottom: 8 }}>
                开启后：①「发现 → 录音采集与纪要」可用（支持息屏录音 + AI 摘要待办）；② 聊天记录语音气泡旁显示「转文字」。关闭即释放服务器模型内存。
              </div>
              <div className="ai-sublabel">默认识别语种</div>
              <div className="seg-control" style={{ marginTop: 4 }}>
                {(asrCfg?.available_langs || [
                  { code: 'zh', label: '普通话', available: true },
                  { code: 'yue', label: '粤语', available: true },
                  { code: 'en', label: 'English', available: true },
                ])
                  .filter((l) => l.available && l.code !== 'zh-hant')
                  .map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      className={`seg-btn ${(asrCfg?.lang || 'zh') === l.code ? 'active' : ''}`}
                      disabled={asrSaving}
                      onClick={() => handleChangeAsrLang(l.code)}
                    >
                      {l.code === 'zh' ? '普通话' : l.label}
                    </button>
                  ))}
              </div>
            </div>
          )}
          <div className="wx-cell" onClick={() => setShowMcp((v) => !v)}>
            <span className="wx-cell-icon tone-teal"><Plug size={15} /></span>
            <span className="wx-cell-title">只读 MCP 接入（T3 / Claude）</span>
            <span className="wx-cell-value">/mcp</span>
          </div>
          {showMcp && (
            <div style={{ padding: '12px 16px', background: 'var(--bg-subtle)', fontSize: 12.5, lineHeight: 1.65 }}>
              <div style={{ color: 'var(--ink-2)', marginBottom: 8 }}>
                标准 Streamable HTTP 只读 MCP（6 个查询工具 · 自动脱敏 · 自动屏蔽已隐藏会话）：
              </div>
              <div
                style={{
                  background: 'var(--bg-solid)',
                  border: '0.5px solid var(--glass-border)',
                  borderRadius: 12,
                  padding: '8px 10px',
                  fontFamily: 'ui-monospace, monospace',
                  fontSize: 11.5,
                  wordBreak: 'break-all',
                  marginBottom: 8,
                }}
              >
                {`${getServerUrl()}/mcp`}
              </div>
              <button
                type="button"
                className="wx-btn secondary"
                style={{ height: 36, fontSize: 12.5 }}
                onClick={async () => {
                  const cfgJson = JSON.stringify(
                    {
                      mcpServers: {
                        'wechat-archive': {
                          type: 'http',
                          url: `${getServerUrl()}/mcp`,
                        },
                      },
                    },
                    null,
                    2
                  );
                  const ok = await copyText(cfgJson);
                  onToast(ok ? '已复制只读 MCP 配置 JSON' : '复制失败');
                }}
              >
                <Copy size={13} /> 复制 MCP 接入配置
              </button>
            </div>
          )}
          <div
            className="wx-cell"
            onClick={() => {
              onSetAboutOpen(true);
              checkVersion(true);
            }}
          >
            <span className="wx-cell-icon tone-green"><Info size={16} /></span>
            <span className="wx-cell-title">关于与版本更新</span>
            {hasAnyUpdate ? (
              <span className="new-badge">NEW</span>
            ) : (
              <span className="wx-cell-value">v{BUILT_WEB_VERSION}</span>
            )}
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
          <div className="wx-cell" onClick={() => setEditingPwd((v) => !v)}>
            <span className="wx-cell-icon tone-amber"><KeyRound size={15} /></span>
            <span className="wx-cell-title">修改登录密码</span>
            <span className="wx-cell-value">{getAuthUser() || '账号安全'}</span>
          </div>
          {editingPwd && (
            <div style={{ padding: '14px 16px', background: 'var(--bg-subtle)' }}>
              <div className="ai-sublabel">当前密码</div>
              <input
                className="ai-input"
                style={{ marginBottom: 8 }}
                type={showPwdInput ? 'text' : 'password'}
                value={oldPwd}
                onChange={(e) => setOldPwd(e.target.value)}
                placeholder="请输入当前密码"
              />
              <div className="ai-sublabel">新密码（至少 6 位）</div>
              <input
                className="ai-input"
                style={{ marginBottom: 8 }}
                type={showPwdInput ? 'text' : 'password'}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="请输入新密码"
              />
              <div className="ai-sublabel">确认新密码</div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                <input
                  className="ai-input"
                  style={{ flex: 1 }}
                  type={showPwdInput ? 'text' : 'password'}
                  value={newPwd2}
                  onChange={(e) => setNewPwd2(e.target.value)}
                  placeholder="再次输入新密码"
                />
                <button
                  type="button"
                  className="wx-btn secondary"
                  style={{ width: 42, height: 40, padding: 0, flex: '0 0 auto' }}
                  onClick={() => setShowPwdInput((v) => !v)}
                >
                  {showPwdInput ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <button
                className="wx-btn primary"
                style={{ height: 40, fontSize: 13.5 }}
                disabled={savingPwd}
                onClick={handleChangePassword}
              >
                {savingPwd ? '更新中...' : '确认修改密码'}
              </button>
            </div>
          )}
        </div>

        {/* 退出登录 / 切换服务器 */}
        <div className="wx-group" style={{ marginBottom: 24 }}>
          <div className="wx-cell" onClick={onLogout}>
            <span className="wx-cell-icon" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
              <LogOut size={15} />
            </span>
            <span className="wx-cell-title" style={{ color: 'var(--danger)', fontWeight: 600 }}>
              退出登录 / 切换服务器
            </span>
          </div>
        </div>
      </div>

      {/* AI 模型配置子页 */}
      {aiConfigOpen && (
        <div className="modal-page">
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left center-align">
                <button className="icon-btn" onClick={() => onSetAiConfigOpen(false)}>
                  <ChevronLeft size={21} />
                </button>
                <span className="wx-header-title compact">AI 模型配置</span>
              </div>
            </div>
          </header>
          <div className="wx-body">
            <div className="ai-card">
              <div className="ai-card-head">
                <span className="ai-card-title">
                  <Bot size={16} color="#8B5CF6" />
                  兼容任意 OpenAI 格式接口
                </span>
                <span className={`status-pill ${aiCfg?.configured ? 'online' : ''}`}>
                  {aiCfg?.configured ? '已配置' : '待配置'}
                </span>
              </div>

              <div className="ai-sublabel">快捷预设地址</div>
              <div className="ai-chip-cloud" style={{ marginBottom: 12 }}>
                {[
                  { label: 'DeepSeek', url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
                  { label: '硅基流动', url: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-72B-Instruct' },
                  { label: '本机自建网关', url: 'http://127.0.0.1:8000/v1', model: '' },
                  { label: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="ai-group-chip"
                    onClick={() => {
                      setAiBaseUrl(p.url);
                      if (p.model) setAiModel(p.model);
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="ai-sublabel">接口 Base URL（以 /v1 结尾）</div>
              <input
                className="ai-input"
                style={{ marginBottom: 10 }}
                value={aiBaseUrl}
                onChange={(e) => setAiBaseUrl(e.target.value)}
                placeholder="https://api.deepseek.com/v1"
              />

              <div className="ai-sublabel">
                API Key {aiCfg?.api_key_set ? `（当前已保存：${aiCfg.api_key_preview}，留空保持不变）` : '（密钥仅保存在你的飞牛 NAS 本地）'}
              </div>
              <input
                className="ai-input"
                type="password"
                style={{ marginBottom: 10 }}
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
                placeholder={aiCfg?.api_key_set ? '如需更换请输入新的 API Key' : 'sk-...'}
              />

              <div className="ai-sublabel">模型名称（Model ID）</div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                <input
                  className="ai-input"
                  style={{ flex: 1 }}
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  placeholder="例如 deepseek-chat / gpt-4o-mini"
                />
                <button
                  type="button"
                  className="wx-btn secondary"
                  style={{ width: 'auto', padding: '0 12px', height: 40, flex: '0 0 auto' }}
                  disabled={aiFetchingModels}
                  onClick={handleFetchAiModels}
                >
                  {aiFetchingModels ? '拉取中...' : '拉取列表'}
                </button>
              </div>

              {aiModels.length > 0 && (
                <select
                  className="ai-select"
                  style={{ marginBottom: 12 }}
                  value={aiModels.includes(aiModel) ? aiModel : ''}
                  onChange={(e) => e.target.value && setAiModel(e.target.value)}
                >
                  <option value="">从拉取的 {aiModels.length} 个模型中选择...</option>
                  {aiModels.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 4 }}>
                <button className="wx-btn primary" style={{ height: 42 }} disabled={aiSaving} onClick={() => handleSaveAiConfig(false)}>
                  {aiSaving ? '保存中...' : '保存配置'}
                </button>
                <button className="wx-btn secondary" style={{ height: 42 }} disabled={aiTesting} onClick={handleTestAi}>
                  <Wifi size={15} /> {aiTesting ? '测试中...' : '测试连通性'}
                </button>
              </div>

              {aiTestMsg && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '9px 11px',
                    borderRadius: 12,
                    fontSize: 12.5,
                    background: aiTestMsg.startsWith('连通正常') ? 'var(--accent-soft)' : 'var(--danger-soft)',
                    color: aiTestMsg.startsWith('连通正常') ? 'var(--accent)' : 'var(--danger)',
                  }}
                >
                  {aiTestMsg}
                </div>
              )}
            </div>

            <div className="ai-card" style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.65 }}>
              <div style={{ fontWeight: 650, color: 'var(--ink)', marginBottom: 4 }}>隐私与安全说明</div>
              • 所有聊天记录检索、统计、词频、照片墙均在你的飞牛 NAS 本地完成。<br />
              • 只有点击「AI 提问 / 提纯 / 回忆录 / 深度复盘 / 帮写回复」时，才会将精选的几十条脱敏片段发送给你自己填写的模型接口。<br />
              • 你的 API Key 仅存储在飞牛 NAS 本地数据库中，不会上传任何第三方。
            </div>
          </div>
        </div>
      )}

      {/* 关于与版本热更新子页 */}
      {aboutOpen && (
        <div className="modal-page">
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left center-align">
                <button className="icon-btn" onClick={() => onSetAboutOpen(false)}>
                  <ChevronLeft size={21} />
                </button>
                <span className="wx-header-title compact">关于与版本更新</span>
              </div>
            </div>
          </header>
          <div className="wx-body">
            <div className="hero-card" style={{ textAlign: 'center', padding: '26px 16px 20px' }}>
              <img
                src="./wisp-icon.png"
                alt="Wisp"
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: 18,
                  margin: '0 auto 12px',
                  display: 'block',
                  boxShadow: '0 8px 20px rgba(7,193,96,0.22)',
                }}
              />
              <div style={{ fontSize: 19, fontWeight: 600 }}>Wisp</div>
              <div style={{ fontSize: 13, color: 'var(--wx-text-2)', marginTop: 4 }}>
                当前界面版本 v{BUILT_WEB_VERSION}
                {localInfo?.isCustomBundle ? '（热更新包）' : '（内置版）'}
              </div>
            </div>

            <div className="sync-card">
              <div className="sync-card-head">
                <div className="sync-card-title">
                  <Sparkles size={18} color="#07C160" />
                  版本检测（飞牛 NAS 更新源）
                </div>
                <span className={`status-pill ${hasAnyUpdate ? 'online' : ''}`}>
                  {hasAnyUpdate ? '有新版本' : '已是最新'}
                </span>
              </div>

              {remoteVer && (
                <div style={{ fontSize: 13, color: 'var(--wx-text-2)', lineHeight: 1.7, marginBottom: 10 }}>
                  <div>NAS 最新界面版本：<strong>v{remoteVer.web_version}</strong>{remoteVer.web_bundle_size > 0 ? ` (${fmtBytes(remoteVer.web_bundle_size)})` : ''}</div>
                  <div>NAS 最新 APK 版本：<strong>v{remoteVer.app_version}</strong> (build {remoteVer.app_version_code})</div>
                  {remoteVer.updated_at && <div>发布时间：{remoteVer.updated_at}</div>}
                </div>
              )}

              {(remoteVer?.changelog || []).length > 0 && (
                <div
                  style={{
                    background: 'var(--wx-surface-2)',
                    borderRadius: 8,
                    padding: '10px 12px',
                    fontSize: 13,
                    lineHeight: 1.65,
                    marginBottom: 12,
                  }}
                >
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>本次更新内容：</div>
                  {remoteVer.changelog.map((line, i) => (
                    <div key={i}>• {line}</div>
                  ))}
                </div>
              )}

              {hasWebUpdate && (
                <button
                  className="wx-btn primary"
                  disabled={updatingOta}
                  onClick={handleHotUpdate}
                  style={{ marginBottom: 8 }}
                >
                  <RefreshCw size={17} className={updatingOta ? 'spin' : ''} />
                  {updatingOta
                    ? '正在下载并热更新...'
                    : `一键热更新到 v${remoteVer.web_version}（免重装 APK）`}
                </button>
              )}

              {hasApkUpdate && (
                <button
                  className="wx-btn primary"
                  style={{ marginBottom: 8, background: '#10AEFF' }}
                  onClick={() => window.open(apiUrl(remoteVer.apk_url), '_blank')}
                >
                  <Download size={17} />
                  下载新版 APK v{remoteVer.app_version} 覆盖安装
                </button>
              )}

              {!hasWebUpdate && !hasApkUpdate && (
                <button
                  className="wx-btn primary"
                  disabled={checkingVer}
                  onClick={() => checkVersion(false)}
                  style={{ marginBottom: 8 }}
                >
                  <RefreshCw size={16} className={checkingVer ? 'spin' : ''} />
                  {checkingVer ? '正在检查 NAS 新版本...' : '检查版本更新'}
                </button>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {isNativeApp() && remoteVer?.web_bundle_ready ? (
                  <button
                    className="wx-btn secondary"
                    disabled={updatingOta}
                    onClick={handleHotUpdate}
                  >
                    <RefreshCw size={14} /> 强制重新热更
                  </button>
                ) : (
                  <button
                    className="wx-btn secondary"
                    onClick={() => window.location.reload()}
                  >
                    <RefreshCw size={14} /> 刷新网页版
                  </button>
                )}
                <button
                  className="wx-btn secondary"
                  onClick={() => window.open(apiUrl('/api/app/apk'), '_blank')}
                >
                  <Download size={14} /> 下载最新 APK
                </button>
              </div>
            </div>

            <div className="wx-group">
              <div className="wx-cell no-icon" style={{ cursor: 'default' }}>
                <span className="wx-cell-title">APK 壳版本</span>
                <span className="wx-cell-value">
                  v{localInfo?.nativeVersionName || BUILT_WEB_VERSION} (build {localInfo?.nativeVersionCode || 2})
                </span>
              </div>
              <div className="wx-cell no-icon" style={{ cursor: 'default' }}>
                <span className="wx-cell-title">NAS 后端版本</span>
                <span className="wx-cell-value">v{statusInfo?.version || '1.1.0'}</span>
              </div>
              <div className="wx-cell no-icon" style={{ cursor: 'default' }}>
                <span className="wx-cell-title">更新源地址</span>
                <span className="wx-cell-value">{getServerUrl().replace(/^https?:\/\//, '')}</span>
              </div>
              {localInfo?.isCustomBundle && (
                <div className="wx-cell no-icon" onClick={handleResetBuiltin}>
                  <span className="wx-cell-title" style={{ color: 'var(--wx-danger)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <RotateCcw size={15} /> 恢复内置初始版本（热更新兜底）
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
