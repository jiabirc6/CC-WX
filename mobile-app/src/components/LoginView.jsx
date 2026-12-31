import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Globe,
  Lock,
  LogIn,
  Server,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  getLanUrl,
  getLastUsername,
  getPublicUrl,
  getRememberLogin,
  isLanAddress,
  loginWithCredentials,
} from '../api';
import { BUILT_WEB_VERSION } from '../hotUpdater';

export default function LoginView({ notice = '', onLoggedIn }) {
  const initPub = getPublicUrl();
  const initLan = getLanUrl();

  // 主栏优先放公网地址（若无公网则放内网），另一条折进备用线路
  const [primaryUrl, setPrimaryUrl] = useState(initPub || initLan || '');
  const [backupUrl, setBackupUrl] = useState(initPub && initLan ? initLan : '');
  const [showBackup, setShowBackup] = useState(Boolean(initPub && initLan));

  const [username, setUsername] = useState(getLastUsername());
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [remember, setRemember] = useState(getRememberLogin());

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(notice || '');

  const primaryKind = useMemo(() => {
    const v = primaryUrl.trim();
    if (!v) return '';
    return isLanAddress(v) ? 'lan' : 'public';
  }, [primaryUrl]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await loginWithCredentials({
        primaryUrl,
        backupUrl: showBackup ? backupUrl : '',
        username,
        password,
        remember,
      });
      onLoggedIn?.(res);
    } catch (err) {
      setError(err?.message || '登录失败，请检查服务器地址和账号密码');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-glow" aria-hidden="true" />
      <div className="login-wrap">
        <div className="login-brand">
          <img
            src="./wisp-icon.png"
            alt="Wisp"
            className="login-logo"
            style={{ objectFit: 'cover', padding: 0, overflow: 'hidden' }}
          />
          <h1 className="login-title">Wisp</h1>
          <p className="login-subtitle">连接你的私人记忆与语音归档服务器</p>
        </div>

        <form className="login-card" onSubmit={handleSubmit}>
          {/* 服务器地址（支持公网域名或内网 IP 自动识别） */}
          <div className="login-field">
            <div className="login-label-row">
              <label className="login-label">服务器地址</label>
              {primaryKind && (
                <span className={`login-kind-pill ${primaryKind}`}>
                  {primaryKind === 'lan' ? (
                    <>
                      <Server size={11} /> 内网 IP
                    </>
                  ) : (
                    <>
                      <Globe size={11} /> 公网域名
                    </>
                  )}
                </span>
              )}
            </div>
            <div className="login-input-wrap">
              <span className="login-input-icon">
                {primaryKind === 'lan' ? <Server size={16} /> : <Globe size={16} />}
              </span>
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="https://wx.example.com 或 192.168.x.x:8765"
                value={primaryUrl}
                onChange={(e) => setPrimaryUrl(e.target.value)}
                required
              />
            </div>

            <button
              type="button"
              className="login-backup-toggle"
              onClick={() => setShowBackup((v) => !v)}
            >
              {showBackup ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              <span>
                {showBackup
                  ? '收起备用线路'
                  : '添加备用线路（支持内网 / 公网自动切换）'}
              </span>
            </button>

            {showBackup && (
              <div className="login-backup-box">
                <div className="login-input-wrap">
                  <span className="login-input-icon">
                    {primaryKind === 'lan' ? <Globe size={16} /> : <Server size={16} />}
                  </span>
                  <input
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder={
                      primaryKind === 'lan'
                        ? '备用公网地址，如 https://wx.example.com'
                        : '备用内网地址，如 http://192.168.1.100:8765'
                    }
                    value={backupUrl}
                    onChange={(e) => setBackupUrl(e.target.value)}
                  />
                </div>
                <div className="login-hint">
                  同时填内网与公网时：在家优先走内网秒开，出门自动切公网直连。
                </div>
              </div>
            )}
          </div>

          {/* 登录账号 */}
          <div className="login-field">
            <label className="login-label">账号</label>
            <div className="login-input-wrap">
              <span className="login-input-icon">
                <User size={16} />
              </span>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="username"
                placeholder="请输入服务器登录账号"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
          </div>

          {/* 登录密码 */}
          <div className="login-field">
            <label className="login-label">密码</label>
            <div className="login-input-wrap">
              <span className="login-input-icon">
                <Lock size={16} />
              </span>
              <input
                type={showPwd ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="请输入登录密码"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="login-eye-btn"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? '隐藏密码' : '显示密码'}
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* 记住登录开关 */}
          <div className="login-remember-row" onClick={() => setRemember((v) => !v)}>
            <div>
              <div className="login-remember-title">记住登录</div>
              <div className="login-remember-sub">
                {remember ? '下次打开自动进入，免重复输入密码' : '仅本次有效，关闭 App 后需重新登录'}
              </div>
            </div>
            <button
              type="button"
              className={`wx-switch ${remember ? 'on' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setRemember((v) => !v);
              }}
              aria-pressed={remember}
            />
          </div>

          {error && <div className="login-error">{error}</div>}

          <button type="submit" className="wx-btn primary login-submit" disabled={loading}>
            <LogIn size={17} />
            {loading ? '正在验证并连接服务器...' : '登 录'}
          </button>
        </form>

        <div className="login-footer">
          <ShieldCheck size={13} />
          <span>支持任意自托管后端 · 加密会话鉴权 · v{BUILT_WEB_VERSION}</span>
        </div>
      </div>
    </div>
  );
}
