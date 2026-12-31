import React, { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Compass, MessageCircle, Search, User, Users } from 'lucide-react';
import {
  api,
  ensureBestRoute,
  getNetworkConfig,
  isAuthenticated,
  isNativeApp,
  logoutSession,
  onAuthChange,
  onServerChange,
} from './api';
import ChatDetailView from './components/ChatDetailView';
import ChatListTab from './components/ChatListTab';
import ContactsTab from './components/ContactsTab';
import DiscoverTab from './components/DiscoverTab';
import LoginView from './components/LoginView';
import MeTab from './components/MeTab';

const CACHE_CHATS_KEY = 'wx_app_chats_cache';
const TABS = [
  { key: 'chats', label: '微信', Icon: MessageCircle },
  { key: 'contacts', label: '通讯录', Icon: Users },
  { key: 'discover', label: '发现', Icon: Compass },
  { key: 'me', label: '我', Icon: User },
];

export default function App() {
  const [authed, setAuthed] = useState(() => isAuthenticated());
  const [authNotice, setAuthNotice] = useState('');
  const [tab, setTab] = useState('chats');
  const [discoverSubPage, setDiscoverSubPage] = useState('');

  const [chats, setChats] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CACHE_CHATS_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [chatsLoading, setChatsLoading] = useState(true);
  const [chatsError, setChatsError] = useState('');

  const [statusInfo, setStatusInfo] = useState(null);
  const [syncInfo, setSyncInfo] = useState(null);
  const [aiCfg, setAiCfg] = useState(null);
  const [asrCfg, setAsrCfg] = useState(null);
  const [netCfg, setNetCfg] = useState(() => getNetworkConfig());
  const [prefs, setPrefs] = useState({ pinned: [], favorites: [], theme: 'system' });

  const [activeChat, setActiveChat] = useState(null);
  const [jumpTarget, setJumpTarget] = useState(null);
  const [bizOpen, setBizOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [aiConfigOpen, setAiConfigOpen] = useState(false);

  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const lastBackPress = useRef(0);

  const showToast = useCallback((msg) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2400);
  }, []);

  // Theme & StatusBar sync
  useEffect(() => {
    const mode = prefs.theme || 'system';
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = mode === 'dark' || (mode === 'system' && media.matches);
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      const bg = dark ? '#08090C' : '#F2F3F7';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
      if (isNativeApp()) {
        StatusBar.setBackgroundColor({ color: bg }).catch(() => {});
        StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
      }
    };
    apply();
    media.addEventListener?.('change', apply);
    return () => media.removeEventListener?.('change', apply);
  }, [prefs.theme]);

  const loadAll = useCallback(async () => {
    setChatsLoading(true);
    setChatsError('');
    try {
      await ensureBestRoute(true);
      const [chatRows, st, pf, sy, ac, asr] = await Promise.all([
        api.chats('', 500),
        api.status().catch(() => null),
        api.getPrefs().catch(() => null),
        api.syncStatus().catch(() => null),
        api.aiConfig().catch(() => null),
        api.asrStatus().catch(() => null),
      ]);
      if (Array.isArray(chatRows)) {
        setChats(chatRows);
        try {
          localStorage.setItem(CACHE_CHATS_KEY, JSON.stringify(chatRows.slice(0, 300)));
        } catch {
          // ignore
        }
      }
      if (st) setStatusInfo(st);
      if (pf) setPrefs((prev) => ({ ...prev, ...pf }));
      if (sy) setSyncInfo(sy);
      if (ac) setAiCfg(ac);
      if (asr) setAsrCfg(asr);
    } catch (e) {
      setChatsError(e.message || '无法连接飞牛 NAS');
    } finally {
      setChatsLoading(false);
    }
  }, []);

  useEffect(() => {
    return onAuthChange(({ authenticated, reason }) => {
      setAuthed(authenticated);
      if (!authenticated) {
        setActiveChat(null);
        setJumpTarget(null);
        setBizOpen(false);
        setAboutOpen(false);
        setAiConfigOpen(false);
        setDiscoverSubPage('');
        setChats([]);
        setStatusInfo(null);
        setSyncInfo(null);
        setAuthNotice(reason === 'expired' ? '登录会话已失效，请重新登录' : '');
      } else {
        setAuthNotice('');
      }
    });
  }, []);

  useEffect(() => {
    if (authed) loadAll();
  }, [authed, loadAll]);

  // 监听线路变化 & 回到前台时自动重检最优线路（内网优先，不通切 CF 公网）
  const prevRouteRef = useRef(netCfg.activeRoute);
  useEffect(() => {
    const off = onServerChange((cfg) => {
      setNetCfg(cfg);
      if (authed && prevRouteRef.current && prevRouteRef.current !== cfg.activeRoute && cfg.routeMode === 'auto') {
        showToast(cfg.activeRoute === 'public' ? '已自动切换至 CF 公网线路' : '已自动切回内网直连');
      }
      prevRouteRef.current = cfg.activeRoute;
    });
    const recheck = () => {
      if (authed && isNativeApp() && getNetworkConfig().routeMode === 'auto') {
        ensureBestRoute(true).catch(() => {});
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') recheck();
    };
    document.addEventListener('visibilitychange', onVis);
    let stateListener;
    if (isNativeApp()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) recheck();
      }).then((h) => {
        stateListener = h;
      });
    }
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVis);
      stateListener?.remove();
    };
  }, [authed, showToast]);

  const prevSyncState = useRef('');
  useEffect(() => {
    if (!authed) return undefined;
    const jobState = syncInfo?.job?.state || 'idle';
    const active = ['waiting_pc', 'pc_scanning', 'pc_uploading', 'importing'].includes(jobState);
    const interval = active ? 1500 : tab === 'me' ? 5000 : 15000;

    const timer = setInterval(async () => {
      try {
        const sy = await api.syncStatus();
        setSyncInfo(sy);
        const cur = sy?.job?.state || 'idle';
        if (prevSyncState.current && prevSyncState.current !== 'done' && cur === 'done') {
          showToast(sy.job.detail || '同步完成，已刷新聊天记录');
          loadAll();
        }
        prevSyncState.current = cur;
      } catch {
        // ignore
      }
    }, interval);
    return () => clearInterval(timer);
  }, [authed, syncInfo?.job?.state, tab, loadAll, showToast]);

  // Android hardware back button
  useEffect(() => {
    if (!isNativeApp()) return;
    let listener;
    CapApp.addListener('backButton', () => {
      if (activeChat) {
        setActiveChat(null);
        setJumpTarget(null);
        return;
      }
      if (aiConfigOpen) {
        setAiConfigOpen(false);
        return;
      }
      if (aboutOpen) {
        setAboutOpen(false);
        return;
      }
      if (discoverSubPage) {
        setDiscoverSubPage('');
        return;
      }
      if (bizOpen) {
        setBizOpen(false);
        return;
      }
      if (tab !== 'chats') {
        setTab('chats');
        return;
      }
      const now = Date.now();
      if (now - lastBackPress.current < 1800) {
        CapApp.exitApp();
      } else {
        lastBackPress.current = now;
        showToast('再按一次返回键退出');
      }
    }).then((h) => {
      listener = h;
    });
    return () => {
      listener?.remove();
    };
  }, [activeChat, aiConfigOpen, aboutOpen, discoverSubPage, bizOpen, tab, showToast]);

  const handleTogglePin = async (wxid) => {
    const cur = prefs.pinned || [];
    const exists = cur.includes(wxid);
    const next = exists ? cur.filter((x) => x !== wxid) : [wxid, ...cur];
    setPrefs((p) => ({ ...p, pinned: next }));
    showToast(exists ? '已取消置顶' : '已置顶');
    try {
      await api.setPrefs({ pinned: next });
    } catch {
      // ignore
    }
  };

  const handleToggleFavorite = async (item) => {
    const cur = prefs.favorites || [];
    const exists = cur.some((x) => x.msg_id === item.msg_id);
    const next = exists ? cur.filter((x) => x.msg_id !== item.msg_id) : [item, ...cur];
    setPrefs((p) => ({ ...p, favorites: next }));
    showToast(exists ? '已取消收藏' : '已收藏');
    try {
      await api.setPrefs({ favorites: next });
    } catch {
      // ignore
    }
  };

  const handleRemoveFavorite = async (msgId) => {
    const next = (prefs.favorites || []).filter((x) => x.msg_id !== msgId);
    setPrefs((p) => ({ ...p, favorites: next }));
    showToast('已移除收藏');
    try {
      await api.setPrefs({ favorites: next });
    } catch {
      // ignore
    }
  };

  const handleChangeTheme = async (theme) => {
    setPrefs((p) => ({ ...p, theme }));
    try {
      await api.setPrefs({ theme });
    } catch {
      // ignore
    }
  };

  const handleHideChat = async (chat) => {
    try {
      await api.toggleExcluded(chat.wxid, chat.display || chat.name || chat.wxid, true);
      setChats((prev) => prev.filter((c) => c.wxid !== chat.wxid));
      showToast(`已隐藏「${chat.display || chat.wxid}」`);
    } catch (e) {
      showToast(`操作失败：${e.message}`);
    }
  };

  const handleStartSync = async (mode = 'pc', includeMedia = true) => {
    try {
      const res = await api.syncRequest(mode, includeMedia);
      setSyncInfo((prev) => ({ ...(prev || {}), job: res.job }));
      prevSyncState.current = res.job?.state || 'waiting_pc';
      showToast(mode === 'pc' ? '已发送一键同步指令到电脑' : '已开始 NAS 增量导入');
    } catch (e) {
      showToast(`启动同步失败：${e.message}`);
    }
  };

  const handleCancelSync = async () => {
    try {
      await api.syncCancel();
      const sy = await api.syncStatus();
      setSyncInfo(sy);
      showToast('已取消同步');
    } catch {
      // ignore
    }
  };

  const openChatByWxid = (wxid, fallbackName = '', target = null) => {
    const found = chats.find((c) => c.wxid === wxid);
    setJumpTarget(target);
    setActiveChat(
      found || {
        wxid,
        display: fallbackName || wxid,
        name: fallbackName || wxid,
        kind: wxid.endsWith('@chatroom') ? 'chatroom' : 'friend',
        msg_count: 0,
      }
    );
  };

  const openGlobalSearch = () => {
    setDiscoverSubPage('search');
    setTab('discover');
  };

  const openAiConfig = () => {
    setDiscoverSubPage('');
    setTab('me');
    setAiConfigOpen(true);
  };

  const job = syncInfo?.job || {};
  const isSyncActive = ['waiting_pc', 'pc_scanning', 'pc_uploading', 'importing'].includes(job.state || '');
  const activeTabIndex = Math.max(0, TABS.findIndex((t) => t.key === tab));

  if (!authed) {
    return (
      <div className="app-shell">
        <LoginView
          notice={authNotice}
          onLoggedIn={(res) => {
            setTab('chats');
            showToast(
              `已登录 ${res.username}（${res.activeRoute === 'public' ? '公网线路' : '内网直连'}）`
            );
          }}
        />
        {toast && <div className="wx-toast">{toast}</div>}
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* Dynamic Island 风格浮动同步状态胶囊（仅同步中或报错时在非「我」页浮动显示） */}
      {!activeChat && tab !== 'me' && (isSyncActive || job.state === 'error') && (
        <div className="island-wrap">
          <div
            className={`island-pill ${job.state === 'error' ? 'error' : ''}`}
            onClick={() => setTab('me')}
          >
            <span className="island-dot" />
            <span className="island-text">
              {job.state === 'error' ? (job.error || '同步异常') : (job.detail || '正在同步微信记录...')}
            </span>
            {isSyncActive && <span className="island-pct">{job.progress || 0}%</span>}
          </div>
        </div>
      )}

      {tab === 'chats' && (
        <ChatListTab
          chats={chats}
          loading={chatsLoading}
          error={chatsError}
          pinnedIds={prefs.pinned}
          syncInfo={syncInfo}
          bizOpen={bizOpen}
          onSetBizOpen={setBizOpen}
          onOpenChat={(c) => {
            setJumpTarget(null);
            setActiveChat(c);
          }}
          onOpenGlobalSearch={openGlobalSearch}
          onQuickSync={() => {
            setTab('me');
            handleStartSync('pc', true);
          }}
          onGoSyncTab={() => setTab('me')}
          onTogglePin={handleTogglePin}
          onHideChat={handleHideChat}
          onReload={loadAll}
        />
      )}

      {tab === 'contacts' && (
        <ContactsTab onOpenChatByWxid={(wxid, name) => openChatByWxid(wxid, name)} />
      )}

      {tab === 'discover' && (
        <DiscoverTab
          subPage={discoverSubPage}
          onSetSubPage={setDiscoverSubPage}
          chats={chats}
          aiCfg={aiCfg}
          asrCfg={asrCfg}
          favorites={prefs.favorites}
          onRemoveFavorite={handleRemoveFavorite}
          onJumpToMessage={(wxid, name, target) => openChatByWxid(wxid, name, target)}
          onOpenChatByWxid={(wxid, name) => openChatByWxid(wxid, name)}
          onOpenAiConfig={openAiConfig}
          onRestoredExcluded={loadAll}
          onToast={showToast}
        />
      )}

      {tab === 'me' && (
        <MeTab
          statusInfo={statusInfo}
          syncInfo={syncInfo}
          netCfg={netCfg}
          theme={prefs.theme}
          aboutOpen={aboutOpen}
          onSetAboutOpen={setAboutOpen}
          aiConfigOpen={aiConfigOpen}
          onSetAiConfigOpen={setAiConfigOpen}
          aiCfg={aiCfg}
          onAiCfgUpdated={setAiCfg}
          asrCfg={asrCfg}
          onAsrCfgUpdated={setAsrCfg}
          onChangeTheme={handleChangeTheme}
          onStartSync={handleStartSync}
          onCancelSync={handleCancelSync}
          onServerChanged={loadAll}
          onLogout={async () => {
            await logoutSession();
            showToast('已退出登录');
          }}
          onToast={showToast}
        />
      )}

      {/* Liquid Glass 悬浮毛玻璃胶囊 Dock + 独立悬浮搜索球（对标推文 00:30 帧） */}
      {!activeChat && !bizOpen && !aboutOpen && !aiConfigOpen && !discoverSubPage && (
        <div className="dock-container">
          <nav className="glass-dock" aria-label="主导航">
            <div
              className="dock-lens"
              style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
            />
            {TABS.map(({ key, label, Icon }) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  className={`dock-tab ${active ? 'active' : ''}`}
                  onClick={() => setTab(key)}
                >
                  <Icon size={20} strokeWidth={active ? 2.25 : 1.75} />
                  <span>{label}</span>
                  {key === 'me' && (isSyncActive || syncInfo?.pc_agent?.online) && (
                    <span className="dock-dot" />
                  )}
                </button>
              );
            })}
          </nav>

          <button className="dock-search-orb" onClick={openGlobalSearch} title="全局搜索">
            <Search size={21} strokeWidth={2.1} />
          </button>
        </div>
      )}

      {activeChat && (
        <ChatDetailView
          chat={activeChat}
          jumpTarget={jumpTarget}
          isPinned={(prefs.pinned || []).includes(activeChat.wxid)}
          favorites={prefs.favorites}
          asrEnabled={Boolean(asrCfg?.enabled)}
          asrLang={asrCfg?.lang || 'zh'}
          onBack={() => {
            setActiveChat(null);
            setJumpTarget(null);
          }}
          onTogglePin={handleTogglePin}
          onHideChat={handleHideChat}
          onToggleFavorite={handleToggleFavorite}
          onToast={showToast}
        />
      )}

      {toast && <div className="wx-toast">{toast}</div>}
    </div>
  );
}
