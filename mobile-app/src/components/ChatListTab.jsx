import React, { useMemo, useRef, useState } from 'react';
import { ChevronLeft, Newspaper, Pin, RefreshCw, Search, X } from 'lucide-react';
import { cleanPreview, fmtChatTime } from '../utils';
import Avatar from './Avatar';

const BIZ_FOLDER_ID = '__biz_folder__';

function isSystemPlaceholder(c) {
  const w = (c.wxid || '').toLowerCase();
  return (
    w === '@placeholder_foldgroup' ||
    w === 'brandservicesessionholder' ||
    w === 'foldgroup' ||
    w.startsWith('@placeholder')
  );
}

function isOfficialChat(c) {
  const w = (c.wxid || '').toLowerCase();
  const k = (c.kind || '').toLowerCase();
  return (
    w.startsWith('gh_') ||
    w === 'brandsessionholder' ||
    w === 'notifymessage' ||
    k === 'official' ||
    k === 'gh' ||
    k === 'biz'
  );
}

export default function ChatListTab({
  chats,
  loading,
  error,
  pinnedIds,
  syncInfo,
  bizOpen,
  onSetBizOpen,
  onOpenChat,
  onOpenGlobalSearch,
  onQuickSync,
  onGoSyncTab,
  onTogglePin,
  onHideChat,
  onReload,
}) {
  const [filterText, setFilterText] = useState('');
  const [bizFilter, setBizFilter] = useState('');
  const [menuChat, setMenuChat] = useState(null);
  const longPressTimer = useRef(null);
  const longPressed = useRef(false);

  const pinnedSet = useMemo(() => new Set(pinnedIds || []), [pinnedIds]);

  const { mainChats, officialChats, normalCount } = useMemo(() => {
    const clean = (chats || []).filter((c) => !isSystemPlaceholder(c));
    const bizAll = clean.filter(isOfficialChat);
    // 聚合列表里排除空的容器占位项 brandsessionholder，只留真实公众号/服务通知
    const realBiz = bizAll
      .filter((c) => (c.wxid || '').toLowerCase() !== 'brandsessionholder')
      .sort((a, b) => (b.last_time || 0) - (a.last_time || 0));
    const normal = clean.filter((c) => !isOfficialChat(c));

    let bizFolder = null;
    if (realBiz.length > 0 || bizAll.length > 0) {
      const latest = (realBiz[0] || bizAll[0]);
      const latestName = latest.display || latest.name || '';
      const rawPrev = cleanPreview(latest.last_preview || '');
      const folderPreview =
        latestName && latestName.toLowerCase() !== 'brandsessionholder'
          ? `${latestName}${rawPrev ? `：${rawPrev}` : ''}`
          : rawPrev || `共 ${realBiz.length} 个公众号`;

      bizFolder = {
        wxid: BIZ_FOLDER_ID,
        kind: 'biz_folder',
        display: '订阅号 / 公众号消息',
        last_time: Math.max(...bizAll.map((x) => x.last_time || 0)),
        last_preview: folderPreview,
        msg_count: realBiz.length,
        _isBizFolder: true,
      };
    }

    const q = filterText.trim().toLowerCase();
    let combined = bizFolder ? [...normal, bizFolder] : [...normal];
    if (q) {
      // 搜索时同时能搜到普通会话和命中的公众号
      const matchedNormal = normal.filter(
        (c) =>
          (c.display || '').toLowerCase().includes(q) ||
          (c.wxid || '').toLowerCase().includes(q) ||
          (c.last_preview || '').toLowerCase().includes(q)
      );
      const matchedBiz = realBiz.filter(
        (c) =>
          (c.display || '').toLowerCase().includes(q) ||
          (c.last_preview || '').toLowerCase().includes(q)
      );
      combined = [...matchedNormal, ...matchedBiz];
    }

    combined.sort((a, b) => {
      const pa = pinnedSet.has(a.wxid) ? 1 : 0;
      const pb = pinnedSet.has(b.wxid) ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return (b.last_time || 0) - (a.last_time || 0);
    });

    return {
      mainChats: combined,
      officialChats: realBiz,
      normalCount: normal.length + (bizFolder ? 1 : 0),
    };
  }, [chats, filterText, pinnedSet]);

  const filteredBizChats = useMemo(() => {
    const q = bizFilter.trim().toLowerCase();
    if (!q) return officialChats;
    return officialChats.filter(
      (c) =>
        (c.display || '').toLowerCase().includes(q) ||
        (c.last_preview || '').toLowerCase().includes(q)
    );
  }, [officialChats, bizFilter]);

  const job = syncInfo?.job || {};
  const isSyncing = ['waiting_pc', 'pc_scanning', 'pc_uploading', 'importing'].includes(job.state);

  const startPress = (chat) => {
    longPressed.current = false;
    longPressTimer.current = setTimeout(() => {
      longPressed.current = true;
      setMenuChat(chat);
    }, 480);
  };

  const cancelPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  return (
    <>
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left">
            <span className="wx-header-title">微信</span>
            {normalCount > 0 && <span className="wx-header-sub">({normalCount})</span>}
          </div>
          <div className="wx-header-actions">
            <button className="icon-btn" onClick={onOpenGlobalSearch} title="全局搜索">
              <Search size={21} />
            </button>
            <button
              className="icon-btn"
              onClick={isSyncing ? onGoSyncTab : onQuickSync}
              title={isSyncing ? '查看同步进度' : '一键同步新消息'}
            >
              <RefreshCw size={20} className={isSyncing ? 'spin' : ''} color={isSyncing ? '#07C160' : undefined} />
            </button>
          </div>
        </div>
        <div className="wx-search-wrap" style={{ paddingTop: 0 }}>
          <div className="wx-search-box">
            <Search size={16} color="#999" />
            <input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="筛选会话或点击右上角全局搜索"
            />
            {filterText && (
              <button className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => setFilterText('')}>
                <X size={15} />
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="wx-body">
        {error && (
          <div className="empty-state">
            <div style={{ marginBottom: 12, color: 'var(--wx-danger)' }}>连接服务器失败：{error}</div>
            <button className="wx-btn primary" style={{ maxWidth: 200 }} onClick={onReload}>
              重新连接
            </button>
          </div>
        )}

        {!error && loading && chats.length === 0 && (
          <div className="empty-state">正在加载聊天列表...</div>
        )}

        {!error && !loading && mainChats.length === 0 && (
          <div className="empty-state">没有匹配的会话</div>
        )}

        {mainChats.length > 0 && (
          <div className="chat-list-shell">
            <div className="chat-list">
              {mainChats.map((c) => {
                const isPinned = pinnedSet.has(c.wxid);
                const isFolder = !!c._isBizFolder;
                const isGroup = !isFolder && (c.kind === 'chatroom' || (c.wxid || '').endsWith('@chatroom'));
                const name = c.display || c.name || c.wxid;
                return (
                  <div
                    key={c.wxid}
                    className={`chat-item ${isPinned ? 'pinned' : ''}`}
                    onClick={() => {
                      if (longPressed.current) return;
                      if (isFolder) onSetBizOpen(true);
                      else onOpenChat(c);
                    }}
                    onTouchStart={() => startPress(c)}
                    onTouchEnd={cancelPress}
                    onTouchMove={cancelPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setMenuChat(c);
                    }}
                  >
                    {isFolder ? (
                      <div className="avatar" style={{ background: 'linear-gradient(145deg, #38BDF8, #0A84FF)' }}>
                        <Newspaper size={22} />
                      </div>
                    ) : (
                      <Avatar wxid={c.wxid} name={name} isGroup={isGroup} />
                    )}
                    <div className="chat-item-main">
                      <div className="chat-item-top">
                        <div className="chat-item-name">
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
                          {isPinned && <Pin size={12} className="pin-icon" />}
                        </div>
                        <span className="chat-item-time">{fmtChatTime(c.last_time)}</span>
                      </div>
                      <div className="chat-item-bottom">
                        <div className="chat-item-preview">{cleanPreview(c.last_preview) || '暂无预览'}</div>
                        {isFolder ? (
                          <span className="chat-item-count">{c.msg_count} 个号</span>
                        ) : (
                          c.msg_count > 0 && (
                            <span className="chat-item-count">
                              {c.msg_count > 9999 ? `${(c.msg_count / 10000).toFixed(1)}w` : c.msg_count}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 合并后的订阅号 / 公众号消息子页 */}
      {bizOpen && (
        <div className="modal-page" style={{ zIndex: 35 }}>
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left center-align">
                <button className="icon-btn" onClick={() => onSetBizOpen(false)}>
                  <ChevronLeft size={21} />
                </button>
                <span className="wx-header-title compact">订阅号 / 公众号</span>
                <span className="wx-header-sub">({officialChats.length})</span>
              </div>
            </div>
            <div className="wx-search-wrap">
              <div className="wx-search-box">
                <Search size={16} color="var(--ink-3)" />
                <input
                  value={bizFilter}
                  onChange={(e) => setBizFilter(e.target.value)}
                  placeholder="搜索公众号名称或最近推送"
                />
                {bizFilter && (
                  <button className="icon-btn ghost" style={{ width: 26, height: 26 }} onClick={() => setBizFilter('')}>
                    <X size={15} />
                  </button>
                )}
              </div>
            </div>
          </header>
          <div className="wx-body">
            <div className="chat-list-shell">
              <div className="chat-list">
                {filteredBizChats.map((c) => {
                  const name = c.display || c.name || c.wxid;
                  return (
                    <div key={c.wxid} className="chat-item" onClick={() => onOpenChat(c)}>
                      <Avatar wxid={c.wxid} name={name} />
                      <div className="chat-item-main">
                        <div className="chat-item-top">
                          <div className="chat-item-name">
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
                          </div>
                          <span className="chat-item-time">{fmtChatTime(c.last_time)}</span>
                        </div>
                        <div className="chat-item-bottom">
                          <div className="chat-item-preview">{cleanPreview(c.last_preview) || '暂无推送预览'}</div>
                          {c.msg_count > 0 && <span className="chat-item-count">{c.msg_count}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {menuChat && (
        <div className="sheet-mask" onClick={() => setMenuChat(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-title">{menuChat.display || menuChat.wxid}</div>
            <button
              className="sheet-btn"
              onClick={() => {
                onTogglePin(menuChat.wxid);
                setMenuChat(null);
              }}
            >
              {pinnedSet.has(menuChat.wxid) ? '取消置顶' : '置顶该聊天'}
            </button>
            {!menuChat._isBizFolder && (
              <button
                className="sheet-btn danger"
                onClick={() => {
                  onHideChat(menuChat);
                  setMenuChat(null);
                }}
              >
                隐藏该会话（加入排除名单）
              </button>
            )}
            <button className="sheet-btn cancel" onClick={() => setMenuChat(null)}>
              取消
            </button>
          </div>
        </div>
      )}
    </>
  );
}
