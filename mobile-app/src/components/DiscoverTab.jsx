import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bot,
  Camera,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Heart,
  Layers,
  Mic,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { fmtFullTime } from '../utils';
import {
  AiAskPage,
  AiGroupDigestPage,
  AiMemoryCapsulePage,
  AiSelfMirrorPage,
} from './AiViews';
import MomentsView from './MomentsView';
import RecorderView from './RecorderView';

function highlightText(text, kw) {
  if (!kw || !text) return text;
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = String(text).split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((p, i) =>
    p.toLowerCase() === kw.toLowerCase() ? (
      <span key={i} className="highlight-kw">{p}</span>
    ) : (
      <React.Fragment key={i}>{p}</React.Fragment>
    )
  );
}

export default function DiscoverTab({
  subPage,
  onSetSubPage,
  chats,
  aiCfg,
  asrCfg,
  favorites,
  onRemoveFavorite,
  onJumpToMessage,
  onOpenChatByWxid,
  onOpenAiConfig,
  onRestoredExcluded,
  onToast,
}) {
  const setSubPage = onSetSubPage;

  // 全局搜索
  const [q, setQ] = useState('');
  const [searchRes, setSearchRes] = useState({ chats: [], messages: [] });
  const [searching, setSearching] = useState(false);

  // 统计
  const [years, setYears] = useState([]);
  const [year, setYear] = useState(0);
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // 隐藏会话
  const [excluded, setExcluded] = useState([]);

  // 全局搜索防抖
  useEffect(() => {
    if (subPage !== 'search') return;
    if (!q.trim()) {
      setSearchRes({ chats: [], messages: [] });
      return;
    }
    let alive = true;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.globalSearch(q.trim(), 60);
        if (alive) setSearchRes(res);
      } catch {
        if (alive) setSearchRes({ chats: [], messages: [] });
      } finally {
        if (alive) setSearching(false);
      }
    }, 260);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [subPage, q]);

  // 统计数据加载
  useEffect(() => {
    if (subPage !== 'stats') return;
    let alive = true;
    (async () => {
      setStatsLoading(true);
      try {
        let targetYear = year;
        if (years.length === 0) {
          const ys = await api.statsYears();
          if (alive && ys.length > 0) {
            setYears(ys);
            targetYear = targetYear || ys[0];
            setYear(targetYear);
          }
        }
        const ov = await api.statsOverview(targetYear);
        if (alive) setStats(ov);
      } catch (e) {
        if (alive) onToast(`统计加载失败：${e.message}`);
      } finally {
        if (alive) setStatsLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [subPage, year]);

  // 隐藏列表加载
  useEffect(() => {
    if (subPage !== 'excluded') return;
    api.getExcluded().then((d) => setExcluded(d.chats || [])).catch(() => setExcluded([]));
  }, [subPage]);

  const restoreExcluded = async (item) => {
    try {
      await api.toggleExcluded(item.wxid, item.name, false);
      setExcluded((prev) => prev.filter((x) => x.wxid !== item.wxid));
      onRestoredExcluded?.();
      onToast(`已恢复显示「${item.name || item.wxid}」`);
    } catch (e) {
      onToast(`恢复失败：${e.message}`);
    }
  };

  return (
    <>
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left">
            <span className="wx-header-title">发现</span>
          </div>
        </div>
      </header>

      <div className="wx-body">
        <div className="wx-group" style={{ marginTop: 8 }}>
          <div className="wx-cell" onClick={() => setSubPage('moments')}>
            <span className="wx-cell-icon tone-green"><Camera size={16} /></span>
            <span className="wx-cell-title">朋友圈相册</span>
            <span className="wx-cell-value">历史归档</span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
        </div>

        <div className="ai-section-label">AI 智能实验室</div>
        <div className="wx-group" style={{ marginTop: 6 }}>
          {asrCfg?.enabled && (
            <div className="wx-cell" onClick={() => setSubPage('recorder')}>
              <span className="wx-cell-icon tone-green"><Mic size={16} /></span>
              <span className="wx-cell-title">录音采集与纪要</span>
              <span className="wx-cell-value">息屏录音 · TinyASR</span>
              <ChevronRight size={17} color="var(--ink-3)" />
            </div>
          )}
          <div className="wx-cell" onClick={() => setSubPage('ai-ask')}>
            <span className="wx-cell-icon tone-purple"><Bot size={16} /></span>
            <span className="wx-cell-title">AI 问聊天记录</span>
            <span className="wx-cell-value">语义问答</span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
          <div className="wx-cell" onClick={() => setSubPage('ai-digest')}>
            <span className="wx-cell-icon tone-blue"><Layers size={16} /></span>
            <span className="wx-cell-title">AI 群干货去水</span>
            <span className="wx-cell-value">技术情报</span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
          <div className="wx-cell" onClick={() => setSubPage('ai-capsule')}>
            <span className="wx-cell-icon tone-rose"><Heart size={16} /></span>
            <span className="wx-cell-title">专属记忆胶囊</span>
            <span className="wx-cell-value">情感年报</span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
          <div className="wx-cell" onClick={() => setSubPage('ai-mirror')}>
            <span className="wx-cell-icon tone-teal"><Sparkles size={16} /></span>
            <span className="wx-cell-title">个人数字镜像</span>
            <span className="wx-cell-value">复盘 · 帮回复</span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
        </div>

        <div className="ai-section-label">检索与归档</div>
        <div className="wx-group" style={{ marginTop: 6 }}>
          <div className="wx-cell" onClick={() => setSubPage('search')}>
            <span className="wx-cell-icon tone-blue"><Search size={16} /></span>
            <span className="wx-cell-title">全局搜索聊天记录</span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
          <div className="wx-cell" onClick={() => setSubPage('favorites')}>
            <span className="wx-cell-icon tone-amber"><Star size={16} /></span>
            <span className="wx-cell-title">我的收藏</span>
            <span className="wx-cell-value">{(favorites || []).length} 条</span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
          <div className="wx-cell" onClick={() => setSubPage('stats')}>
            <span className="wx-cell-icon tone-green"><BarChart3 size={16} /></span>
            <span className="wx-cell-title">年度聊天报告与统计</span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
          <div className="wx-cell" onClick={() => setSubPage('excluded')}>
            <span className="wx-cell-icon tone-slate"><EyeOff size={16} /></span>
            <span className="wx-cell-title">已隐藏的会话管理</span>
            <ChevronRight size={17} color="var(--ink-3)" />
          </div>
        </div>
      </div>

      {/* 朋友圈历史相册 */}
      {subPage === 'moments' && (
        <MomentsView onBack={() => setSubPage('')} onToast={onToast} />
      )}

      {/* 录音采集与 AI 纪要 */}
      {subPage === 'recorder' && (
        <RecorderView
          asrCfg={asrCfg}
          aiCfg={aiCfg}
          onBack={() => setSubPage('')}
          onOpenAiConfig={onOpenAiConfig}
          onToast={onToast}
        />
      )}

      {/* AI 4 大深度能力子页 */}
      {subPage === 'ai-ask' && (
        <AiAskPage
          chats={chats}
          aiCfg={aiCfg}
          onBack={() => setSubPage('')}
          onJumpToMessage={(wxid, name, target) => onJumpToMessage(wxid, name, target)}
          onOpenAiConfig={onOpenAiConfig}
          onToast={onToast}
        />
      )}
      {subPage === 'ai-digest' && (
        <AiGroupDigestPage
          chats={chats}
          aiCfg={aiCfg}
          onBack={() => setSubPage('')}
          onJumpToMessage={(wxid, name, target) => onJumpToMessage(wxid, name, target)}
          onOpenAiConfig={onOpenAiConfig}
          onToast={onToast}
        />
      )}
      {subPage === 'ai-capsule' && (
        <AiMemoryCapsulePage
          chats={chats}
          aiCfg={aiCfg}
          onBack={() => setSubPage('')}
          onJumpToMessage={(wxid, name, target) => onJumpToMessage(wxid, name, target)}
          onOpenAiConfig={onOpenAiConfig}
          onToast={onToast}
        />
      )}
      {subPage === 'ai-mirror' && (
        <AiSelfMirrorPage
          chats={chats}
          aiCfg={aiCfg}
          onBack={() => setSubPage('')}
          onOpenChatByWxid={(wxid, name) => onOpenChatByWxid(wxid, name)}
          onOpenAiConfig={onOpenAiConfig}
          onToast={onToast}
        />
      )}

      {/* 全局搜索子页 */}
      {subPage === 'search' && (
        <div className="modal-page">
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left">
                <button className="icon-btn" onClick={() => setSubPage('')}>
                  <ChevronLeft size={24} />
                </button>
                <div className="wx-search-box" style={{ flex: 1 }}>
                  <Search size={16} color="#999" />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="搜索全部 83 万条聊天记录..."
                    autoFocus
                  />
                  {q && (
                    <button className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => setQ('')}>
                      <X size={15} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </header>
          <div className="wx-body">
            {searching && <div className="empty-state">全文检索中...</div>}
            {!searching && !q.trim() && (
              <div className="empty-state">输入任意关键词，秒搜全部联系人、群聊与历史消息</div>
            )}
            {!searching && q.trim() && searchRes.chats.length === 0 && searchRes.messages.length === 0 && (
              <div className="empty-state">未找到与「{q}」相关的聊天记录</div>
            )}

            {searchRes.chats.length > 0 && (
              <>
                <div style={{ padding: '10px 14px 6px', fontSize: 12, color: 'var(--wx-text-2)' }}>
                  相关会话 ({searchRes.chats.length})
                </div>
                <div className="chat-list">
                  {searchRes.chats.map((c) => (
                    <div
                      key={c.wxid}
                      className="chat-item"
                      onClick={() => {
                        setSubPage('');
                        onOpenChatByWxid(c.wxid, c.display || c.name || c.wxid);
                      }}
                    >
                      <div className="chat-item-main">
                        <div className="chat-item-name">{highlightText(c.display || c.wxid, q.trim())}</div>
                      </div>
                      <ChevronRight size={16} color="var(--wx-text-3)" />
                    </div>
                  ))}
                </div>
              </>
            )}

            {searchRes.messages.length > 0 && (
              <>
                <div style={{ padding: '12px 14px 6px', fontSize: 12, color: 'var(--wx-text-2)' }}>
                  匹配消息 ({searchRes.messages.length}) · 点击直达上下文
                </div>
                <div className="chat-list">
                  {searchRes.messages.map((m) => (
                    <div
                      key={m.id}
                      className="chat-item"
                      onClick={() => {
                        setSubPage('');
                        onJumpToMessage(m.chat, m.chat_name, { msg_id: m.id, create_time: m.create_time });
                      }}
                    >
                      <div className="chat-item-main">
                        <div className="chat-item-top">
                          <span style={{ fontSize: 14, fontWeight: 500 }}>{m.chat_name || m.chat}</span>
                          <span className="chat-item-time">{fmtFullTime(m.create_time)}</span>
                        </div>
                        <div className="chat-item-preview" style={{ whiteSpace: 'normal' }}>
                          {highlightText(m.preview || m.content || '', q.trim())}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 我的收藏子页 */}
      {subPage === 'favorites' && (
        <div className="modal-page">
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left">
                <button className="icon-btn" onClick={() => setSubPage('')}>
                  <ChevronLeft size={24} />
                </button>
                <span className="wx-header-title">我的收藏</span>
              </div>
            </div>
          </header>
          <div className="wx-body">
            {(!favorites || favorites.length === 0) ? (
              <div className="empty-state">还没有收藏消息，在聊天页长按任意消息即可收藏</div>
            ) : (
              <div className="chat-list">
                {favorites.map((f) => (
                  <div
                    key={f.msg_id}
                    className="chat-item"
                    onClick={() => {
                      setSubPage('');
                      onJumpToMessage(f.chat, f.chat_name, { msg_id: f.msg_id, create_time: f.create_time });
                    }}
                  >
                    <div className="chat-item-main">
                      <div className="chat-item-top">
                        <span style={{ fontSize: 13.5, fontWeight: 500 }}>
                          {f.chat_name} · {f.sender_name}
                        </span>
                        <span className="chat-item-time">{fmtFullTime(f.create_time)}</span>
                      </div>
                      <div className="chat-item-preview" style={{ whiteSpace: 'normal' }}>{f.content}</div>
                    </div>
                    <button
                      className="icon-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveFavorite(f.msg_id);
                      }}
                    >
                      <Trash2 size={16} color="var(--wx-text-3)" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 年度统计子页 */}
      {subPage === 'stats' && (
        <div className="modal-page">
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left">
                <button className="icon-btn" onClick={() => setSubPage('')}>
                  <ChevronLeft size={24} />
                </button>
                <span className="wx-header-title">聊天数据统计</span>
              </div>
            </div>
            {years.length > 0 && (
              <div className="pill-row">
                {years.map((y) => (
                  <button
                    key={y}
                    className={`pill ${year === y ? 'active' : ''}`}
                    onClick={() => setYear(y)}
                  >
                    {y} 年
                  </button>
                ))}
              </div>
            )}
          </header>
          <div className="wx-body">
            {statsLoading && <div className="empty-state">正在统计数据...</div>}
            {!statsLoading && stats && (
              <>
                <div className="kpi-grid">
                  <div className="kpi-card">
                    <div className="kpi-num">{(stats.total_year || 0).toLocaleString()}</div>
                    <div className="kpi-label">{stats.year} 年消息数</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-num">{(stats.active_days || 0).toLocaleString()} 天</div>
                    <div className="kpi-label">活跃天数</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-num">{(stats.sent || 0).toLocaleString()}</div>
                    <div className="kpi-label">我发出的消息</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-num">{(stats.recv || 0).toLocaleString()}</div>
                    <div className="kpi-label">收到的消息</div>
                  </div>
                </div>

                {stats.busiest_day && (
                  <div className="chart-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 13.5, color: 'var(--wx-text-2)' }}>最热聊的一天</span>
                    <strong style={{ color: 'var(--wx-green)' }}>
                      {stats.busiest_day.date}（{stats.busiest_day.count.toLocaleString()} 条）
                    </strong>
                  </div>
                )}

                <div className="chart-card">
                  <div className="chart-title">月度消息分布</div>
                  <div className="bar-chart">
                    {(stats.monthly || []).map((v, i) => {
                      const max = Math.max(1, ...(stats.monthly || [1]));
                      return (
                        <div key={i} className="bar-col">
                          <div className="bar-fill" style={{ height: `${Math.max(3, (v / max) * 100)}%` }} />
                          <span className="bar-lbl">{i + 1}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="chart-card">
                  <div className="chart-title">24 小时活跃时段</div>
                  <div className="bar-chart" style={{ height: 90 }}>
                    {(stats.hourly || []).map((v, i) => {
                      const max = Math.max(1, ...(stats.hourly || [1]));
                      return (
                        <div key={i} className="bar-col">
                          <div className="bar-fill" style={{ height: `${Math.max(3, (v / max) * 100)}%` }} />
                          <span className="bar-lbl">{i % 4 === 0 ? i : ''}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="chart-card">
                  <div className="chart-title">热聊 Top 20（点击进入）</div>
                  {(stats.top_chats || []).map((tc, i) => (
                    <div
                      key={tc.chat}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '9px 0',
                        borderBottom: '0.5px solid var(--wx-border)',
                        cursor: 'pointer',
                      }}
                      onClick={() => {
                        setSubPage('');
                        onOpenChatByWxid(tc.chat, tc.name);
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: 10 }}>
                        <span style={{ color: i < 3 ? 'var(--wx-green)' : 'var(--wx-text-3)', fontWeight: 700, marginRight: 8 }}>
                          {i + 1}
                        </span>
                        {tc.name}
                      </span>
                      <span style={{ fontSize: 13, color: 'var(--wx-text-2)', flex: '0 0 auto' }}>
                        {tc.count.toLocaleString()} 条
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 已隐藏会话管理 */}
      {subPage === 'excluded' && (
        <div className="modal-page">
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left">
                <button className="icon-btn" onClick={() => setSubPage('')}>
                  <ChevronLeft size={24} />
                </button>
                <span className="wx-header-title">已隐藏的会话</span>
              </div>
            </div>
          </header>
          <div className="wx-body">
            {excluded.length === 0 ? (
              <div className="empty-state">暂无隐藏会话</div>
            ) : (
              <div className="chat-list">
                {excluded.map((item) => (
                  <div key={item.wxid} className="chat-item" style={{ cursor: 'default' }}>
                    <div className="chat-item-main">
                      <div className="chat-item-name">{item.name || item.wxid}</div>
                      <div className="chat-item-preview" style={{ fontSize: 12 }}>{item.wxid}</div>
                    </div>
                    <button
                      className="wx-btn secondary"
                      style={{ width: 'auto', padding: '0 12px', height: 32 }}
                      onClick={() => restoreExcluded(item)}
                    >
                      恢复显示
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
