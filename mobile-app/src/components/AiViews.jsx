import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Heart,
  Layers,
  MessageSquareText,
  Moon,
  Send,
  Settings2,
  Sparkles,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { api, apiUrl } from '../api';
import { copyText } from '../utils';
import Avatar from './Avatar';

/* ============================================================================
   Lightweight Markdown Renderer (headings, bold, bullets, quotes, [#N] chips)
   ============================================================================ */
function renderInline(text, onCiteClick) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|\[#\d+\])/g);
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
      return <strong key={i}>{p.slice(2, -2)}</strong>;
    }
    const cm = p.match(/^\[#(\d+)\]$/);
    if (cm) {
      const idx = Number(cm[1]);
      return (
        <button
          key={i}
          type="button"
          className="ai-cite-chip"
          onClick={() => onCiteClick?.(idx)}
        >
          #{idx}
        </button>
      );
    }
    return <React.Fragment key={i}>{p}</React.Fragment>;
  });
}

function SimpleMarkdown({ text, onCiteClick }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="ai-md">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="ai-md-gap" />;
        if (line.startsWith('### ')) {
          return <h4 key={i} className="ai-md-h">{renderInline(line.slice(4), onCiteClick)}</h4>;
        }
        if (line.startsWith('## ')) {
          return <h3 key={i} className="ai-md-h lg">{renderInline(line.slice(3), onCiteClick)}</h3>;
        }
        if (line.startsWith('> ')) {
          return <blockquote key={i} className="ai-md-quote">{renderInline(line.slice(2), onCiteClick)}</blockquote>;
        }
        if (line.startsWith('- ') || line.startsWith('* ') || line.startsWith('• ')) {
          return (
            <div key={i} className="ai-md-li">
              <span className="ai-md-dot">•</span>
              <span>{renderInline(line.slice(2), onCiteClick)}</span>
            </div>
          );
        }
        return <p key={i} className="ai-md-p">{renderInline(line, onCiteClick)}</p>;
      })}
    </div>
  );
}

/* ============================================================================
   Shared AI Config Hint Banner (when LLM is not configured yet)
   ============================================================================ */
function AiConfigBanner({ aiCfg, onOpenAiConfig }) {
  if (!aiCfg || aiCfg.configured) return null;
  return (
    <div className="ai-banner" onClick={onOpenAiConfig}>
      <div className="ai-banner-left">
        <Settings2 size={16} />
        <div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>未配置 AI 模型（当前可先使用本地检索与统计）</div>
          <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>
            点击前往「我 → AI 模型配置」填入任意 OpenAI 兼容接口即可解锁智能总结
          </div>
        </div>
      </div>
      <ChevronRight size={16} />
    </div>
  );
}

/* ============================================================================
   Feature 1: AI 语义问答（问聊天记录 + 原文证据直达跳转）
   ============================================================================ */
const ASK_PRESETS = [
  '我和宝宝最近聊过哪些想吃或想去的地方？',
  '车友群里大家推荐过哪些 CS55PLUS 保养或配件？',
  '技术群里最近讨论了哪些好用的开源工具？',
  '工作群里近期有哪些需要跟进的事情？',
];

export function AiAskPage({ chats, aiCfg, onBack, onJumpToMessage, onOpenAiConfig, onToast }) {
  const [question, setQuestion] = useState('');
  const [scopeChat, setScopeChat] = useState('');
  const [days, setDays] = useState(0);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const selectableChats = useMemo(
    () => (chats || []).filter((c) => c.wxid && !c.wxid.startsWith('gh_')).slice(0, 80),
    [chats]
  );

  const runAsk = async (qOverride) => {
    const q = (qOverride !== undefined ? qOverride : question).trim();
    if (!q) {
      onToast('先输入你想问聊天记录的问题');
      return;
    }
    if (qOverride !== undefined) setQuestion(qOverride);
    setLoading(true);
    try {
      const res = await api.aiAsk({ question: q, chat: scopeChat, days });
      setResult(res);
    } catch (e) {
      onToast(`提问失败：${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  const jumpToEvidence = (ev) => {
    if (!ev) return;
    onJumpToMessage(ev.chat, ev.chat_name, { msg_id: ev.msg_id, create_time: ev.create_time });
  };

  const handleCiteClick = (idx) => {
    const ev = (result?.evidences || []).find((e) => e.idx === idx);
    if (ev) jumpToEvidence(ev);
  };

  return (
    <div className="modal-page">
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left center-align">
            <button className="icon-btn" onClick={onBack}>
              <ChevronLeft size={21} />
            </button>
            <span className="wx-header-title compact">AI 问聊天记录</span>
          </div>
          <div className="wx-header-right">
            <button className="icon-btn" onClick={onOpenAiConfig} title="AI 模型配置">
              <Settings2 size={18} />
            </button>
          </div>
        </div>
      </header>

      <div className="wx-body">
        <AiConfigBanner aiCfg={aiCfg} onOpenAiConfig={onOpenAiConfig} />

        <div className="ai-card">
          <div className="ai-card-head">
            <span className="ai-card-title">
              <Bot size={16} color="var(--accent)" />
              用自然语言向 83 万条记录提问
            </span>
          </div>

          <textarea
            className="ai-textarea"
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="例如：去年和谁聊过装修报价？或者最近 AI 群里大家推荐了什么工具？"
          />

          <div className="ai-filter-row">
            <select
              className="ai-select"
              value={scopeChat}
              onChange={(e) => setScopeChat(e.target.value)}
            >
              <option value="">全部会话</option>
              {selectableChats.map((c) => (
                <option key={c.wxid} value={c.wxid}>
                  {c.display || c.name || c.wxid}
                </option>
              ))}
            </select>

            <select
              className="ai-select narrow"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              <option value={0}>全部时间</option>
              <option value={7}>近 7 天</option>
              <option value={30}>近 30 天</option>
              <option value={180}>近半年</option>
              <option value={365}>近一年</option>
            </select>
          </div>

          <button className="wx-btn primary" disabled={loading} onClick={() => runAsk()}>
            <Send size={16} />
            {loading ? '正在检索并推理...' : '立即检索回答'}
          </button>

          {!result && (
            <div style={{ marginTop: 12 }}>
              <div className="ai-sublabel">试试这样问：</div>
              <div className="ai-chip-cloud">
                {ASK_PRESETS.map((p) => (
                  <button key={p} className="ai-prompt-chip" onClick={() => runAsk(p)}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {result && (
          <>
            <div className="ai-card">
              <div className="ai-card-head">
                <span className="ai-card-title">
                  <Sparkles size={16} color="var(--accent)" />
                  {result.llm_used ? 'AI 综合回答' : '检索结果摘要'}
                </span>
                {result.model && <span className="ai-meta-tag">{result.model}</span>}
              </div>

              {(result.keywords || []).length > 0 && (
                <div className="ai-kw-row">
                  <span>检索词：</span>
                  {result.keywords.map((k) => (
                    <span key={k} className="ai-kw-tag">{k}</span>
                  ))}
                </div>
              )}

              <SimpleMarkdown text={result.answer} onCiteClick={handleCiteClick} />
            </div>

            {(result.evidences || []).length > 0 && (
              <div className="ai-card">
                <div className="ai-card-head">
                  <span className="ai-card-title">
                    原文证据 ({result.evidences.length})
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>点击直达聊天上下文</span>
                </div>
                <div className="ai-evidence-list">
                  {result.evidences.map((ev) => (
                    <div key={`${ev.msg_id}-${ev.idx}`} className="ai-evidence-item" onClick={() => jumpToEvidence(ev)}>
                      <div className="ai-evidence-top">
                        <span className="ai-cite-badge">#{ev.idx}</span>
                        <span className="ai-evidence-chat">{ev.chat_name}</span>
                        <span className="ai-evidence-time tnum">{ev.time_str}</span>
                      </div>
                      <div className="ai-evidence-body">
                        <span className="ai-evidence-who">{ev.sender}：</span>
                        {ev.content}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   Feature 2: AI 技术群干货去水提纯（私人情报站）
   ============================================================================ */
const DIGEST_WINDOWS = [
  { hours: 24, label: '24 小时' },
  { hours: 72, label: '近 3 天' },
  { hours: 168, label: '近 7 天' },
  { hours: 720, label: '近 30 天' },
];

export function AiGroupDigestPage({ chats, aiCfg, onBack, onJumpToMessage, onOpenAiConfig, onToast }) {
  const groups = useMemo(
    () => (chats || []).filter((c) => c.kind === 'chatroom' || (c.wxid || '').endsWith('@chatroom')),
    [chats]
  );

  const [selected, setSelected] = useState([]);
  const [hours, setHours] = useState(72);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);

  // 自动预选技术/AI 交流群
  useEffect(() => {
    if (selected.length > 0 || groups.length === 0) return;
    const kw = ['ai', '开源', 'agent', 'code', 'dev', 'pi-web', '鲲鹏', '技术', '学习', '交流', 'player'];
    const tech = groups.filter((g) => kw.some((k) => (g.display || g.name || '').toLowerCase().includes(k)));
    setSelected((tech.length > 0 ? tech : groups).slice(0, 5).map((g) => g.wxid));
  }, [groups]);

  const toggleGroup = (wxid) => {
    setSelected((prev) =>
      prev.includes(wxid) ? prev.filter((x) => x !== wxid) : prev.length >= 10 ? prev : [...prev, wxid]
    );
  };

  const runDigest = async () => {
    setLoading(true);
    try {
      const res = await api.aiGroupDigest({ chats: selected, hours });
      setData(res);
    } catch (e) {
      onToast(`提纯失败：${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyMd = async () => {
    if (!data) return;
    const linksSection = (data.links || []).length
      ? '\n\n### 🔗 群内分享链接与项目\n' +
        data.links.map((l) => `- [${l.is_github ? 'GitHub' : '链接'} | ${l.chat_name}] ${l.url} — ${(l.title || '').replace(/\s+/g, ' ').slice(0, 70)}`).join('\n')
      : '';
    const ok = await copyText(`${data.summary_md}${linksSection}`);
    onToast(ok ? '已复制 Markdown 简报，可直接粘贴到 Obsidian' : '复制失败');
  };

  return (
    <div className="modal-page">
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left center-align">
            <button className="icon-btn" onClick={onBack}>
              <ChevronLeft size={21} />
            </button>
            <span className="wx-header-title compact">AI 群干货去水</span>
          </div>
          <div className="wx-header-right">
            <button className="icon-btn" onClick={onOpenAiConfig} title="AI 模型配置">
              <Settings2 size={18} />
            </button>
          </div>
        </div>
      </header>

      <div className="wx-body">
        <AiConfigBanner aiCfg={aiCfg} onOpenAiConfig={onOpenAiConfig} />

        <div className="ai-card">
          <div className="ai-card-head">
            <span className="ai-card-title">
              <Layers size={16} color="var(--blue)" />
              选择要提纯的群聊 ({selected.length}/10)
            </span>
            {selected.length > 0 && (
              <button className="ai-link-btn" onClick={() => setSelected([])}>清空</button>
            )}
          </div>

          <div className="ai-group-picker">
            {groups.slice(0, 28).map((g) => {
              const on = selected.includes(g.wxid);
              return (
                <button
                  key={g.wxid}
                  type="button"
                  className={`ai-group-chip ${on ? 'active' : ''}`}
                  onClick={() => toggleGroup(g.wxid)}
                >
                  {g.display || g.name || g.wxid}
                </button>
              );
            })}
          </div>

          <div className="seg-control" style={{ gridTemplateColumns: 'repeat(4, 1fr)', margin: '12px 0' }}>
            {DIGEST_WINDOWS.map((w) => (
              <button
                key={w.hours}
                className={`seg-btn ${hours === w.hours ? 'active' : ''}`}
                onClick={() => setHours(w.hours)}
              >
                {w.label}
              </button>
            ))}
          </div>

          <button className="wx-btn primary" disabled={loading} onClick={runDigest}>
            <Wand2 size={16} />
            {loading ? '正在扫描群聊并提纯干货...' : '开始去水提纯'}
          </button>
        </div>

        {data && (
          <>
            <div className="kpi-grid">
              <div className="kpi-card">
                <div className="kpi-num">{(data.total_messages || 0).toLocaleString()}</div>
                <div className="kpi-label">扫描群消息</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-num accent">{(data.signal_messages || 0).toLocaleString()}</div>
                <div className="kpi-label">有效讨论 · {(data.links || []).length} 个链接</div>
              </div>
            </div>

            <div className="ai-card">
              <div className="ai-card-head">
                <span className="ai-card-title">
                  <Sparkles size={16} color="var(--accent)" />
                  情报简报
                </span>
                <button className="ai-action-pill" onClick={handleCopyMd}>
                  <Copy size={13} /> 复制 Markdown
                </button>
              </div>
              <SimpleMarkdown text={data.summary_md} />
            </div>

            {(data.links || []).length > 0 && (
              <div className="ai-card">
                <div className="ai-card-head">
                  <span className="ai-card-title">
                    群内提取的开源项目与链接 ({data.links.length})
                  </span>
                </div>
                <div className="ai-evidence-list">
                  {data.links.map((lk, i) => (
                    <div key={`${lk.url}-${i}`} className="ai-evidence-item">
                      <div className="ai-evidence-top">
                        {lk.is_github && <span className="ai-github-tag">GitHub</span>}
                        <span className="ai-evidence-chat">{lk.chat_name}</span>
                        <span className="ai-evidence-time tnum">{lk.time_str}</span>
                      </div>
                      <div className="ai-evidence-body" style={{ marginBottom: 6 }}>
                        {(lk.title || lk.url).slice(0, 110)}
                      </div>
                      <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
                        <a
                          href={lk.url}
                          target="_blank"
                          rel="noreferrer"
                          className="ai-ext-link"
                        >
                          <ExternalLink size={12} /> 打开链接
                        </a>
                        <button
                          type="button"
                          className="ai-link-btn"
                          onClick={() => onJumpToMessage(lk.chat, lk.chat_name, { msg_id: lk.msg_id, create_time: lk.create_time })}
                        >
                          查看群聊上下文
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   Feature 3: 专属情感年报 & 记忆胶囊
   ============================================================================ */
export function AiMemoryCapsulePage({ chats, aiCfg, onBack, onJumpToMessage, onOpenAiConfig, onToast }) {
  const friendChats = useMemo(
    () => (chats || []).filter((c) => c.wxid && !c.wxid.startsWith('gh_') && !c.wxid.endsWith('@chatroom')),
    [chats]
  );

  const [targetChat, setTargetChat] = useState('');
  const [years, setYears] = useState([]);
  const [year, setYear] = useState(0);
  const [loading, setLoading] = useState(false);
  const [capsule, setCapsule] = useState(null);
  const [story, setStory] = useState('');
  const [storyLoading, setStoryLoading] = useState(false);

  useEffect(() => {
    api.statsYears().then((ys) => Array.isArray(ys) && setYears(ys)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!targetChat && friendChats.length > 0) {
      setTargetChat(friendChats[0].wxid);
    }
  }, [friendChats, targetChat]);

  useEffect(() => {
    if (!targetChat) return;
    let alive = true;
    setLoading(true);
    setStory('');
    api
      .memoryCapsule(targetChat, year)
      .then((d) => alive && setCapsule(d))
      .catch((e) => alive && onToast(`记忆胶囊加载失败：${e.message}`))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [targetChat, year]);

  const generateStory = async () => {
    if (!targetChat) return;
    setStoryLoading(true);
    try {
      const res = await api.memoryCapsuleStory(targetChat, year);
      setStory(res.story || '');
    } catch (e) {
      onToast(e.message || '生成回忆录失败');
    } finally {
      setStoryLoading(false);
    }
  };

  const exportHtml = () => {
    if (!targetChat) return;
    const url = apiUrl(`/api/ai/memory-capsule/export?chat=${encodeURIComponent(targetChat)}${year ? `&year=${year}` : ''}`);
    window.open(url, '_blank');
    onToast('正在导出精装 HTML 纪念册...');
  };

  return (
    <div className="modal-page">
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left center-align">
            <button className="icon-btn" onClick={onBack}>
              <ChevronLeft size={21} />
            </button>
            <span className="wx-header-title compact">专属记忆胶囊</span>
          </div>
          <div className="wx-header-right">
            <button className="icon-btn" onClick={exportHtml} title="导出 HTML 纪念册">
              <Download size={18} />
            </button>
          </div>
        </div>
        <div className="pill-row">
          <button className={`pill ${year === 0 ? 'active' : ''}`} onClick={() => setYear(0)}>
            全部时光
          </button>
          {years.map((y) => (
            <button key={y} className={`pill ${year === y ? 'active' : ''}`} onClick={() => setYear(y)}>
              {y} 年
            </button>
          ))}
        </div>
      </header>

      <div className="wx-body">
        <AiConfigBanner aiCfg={aiCfg} onOpenAiConfig={onOpenAiConfig} />

        <div className="ai-card" style={{ padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar wxid={targetChat} name={capsule?.chat_name || '?'} size="sm" />
            <select
              className="ai-select"
              style={{ flex: 1 }}
              value={targetChat}
              onChange={(e) => setTargetChat(e.target.value)}
            >
              {friendChats.slice(0, 120).map((c) => (
                <option key={c.wxid} value={c.wxid}>
                  {c.display || c.name || c.wxid} ({(c.msg_count || 0).toLocaleString()} 条)
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && <div className="empty-state">正在翻阅你们的共同记忆...</div>}

        {!loading && capsule && (
          <>
            <div className="hero-card" style={{ textAlign: 'center' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#F43F5E', fontSize: 12.5, fontWeight: 600 }}>
                <Heart size={14} fill="#F43F5E" />
                {capsule.first_date ? `${capsule.first_date} — ${capsule.last_date}` : '时光胶囊'}
              </div>
              <div style={{ fontSize: 22, fontWeight: 750, marginTop: 6, letterSpacing: '-0.02em' }}>
                与「{capsule.chat_name}」的记忆
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 4 }}>
                共同走过 <strong className="tnum" style={{ color: 'var(--accent)' }}>{capsule.active_days}</strong> 个聊天的日子
              </div>

              <div className="hero-metrics">
                <div className="hero-metric">
                  <div className="hero-metric-val">{(capsule.total || 0).toLocaleString()}</div>
                  <div className="hero-metric-lbl">总消息</div>
                </div>
                <div className="hero-metric">
                  <div className="hero-metric-val">{(capsule.media_counts?.image || 0).toLocaleString()}</div>
                  <div className="hero-metric-lbl">共同照片</div>
                </div>
                <div className="hero-metric">
                  <div className="hero-metric-val">{(capsule.media_counts?.voice || 0).toLocaleString()}</div>
                  <div className="hero-metric-lbl">语音消息</div>
                </div>
              </div>
            </div>

            <div className="ai-card">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button className="wx-btn primary" style={{ height: 42, fontSize: 13.5 }} disabled={storyLoading} onClick={generateStory}>
                  <Sparkles size={15} />
                  {storyLoading ? 'AI 撰写中...' : 'AI 生成回忆录'}
                </button>
                <button className="wx-btn secondary" style={{ height: 42 }} onClick={exportHtml}>
                  <Download size={15} />
                  导出 HTML 纪念册
                </button>
              </div>
              {story && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '0.5px solid var(--hairline)' }}>
                  <SimpleMarkdown text={story} />
                </div>
              )}
            </div>

            {capsule.busiest_day && (
              <div className="ai-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 13.5, color: 'var(--ink-2)' }}>聊得最热络的一天</span>
                <strong className="tnum" style={{ color: 'var(--accent)', fontSize: 14 }}>
                  {capsule.busiest_day.date}（{capsule.busiest_day.count.toLocaleString()} 条）
                </strong>
              </div>
            )}

            {capsule.latest_night && (
              <div
                className="ai-card"
                style={{ cursor: 'pointer' }}
                onClick={() =>
                  onJumpToMessage(capsule.chat, capsule.chat_name, {
                    msg_id: capsule.latest_night.msg_id,
                    create_time: capsule.latest_night.create_time,
                  })
                }
              >
                <div className="ai-card-head" style={{ marginBottom: 6 }}>
                  <span className="ai-card-title">
                    <Moon size={15} color="#8B5CF6" />
                    聊得最晚的一夜
                  </span>
                  <span className="tnum" style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                    {capsule.latest_night.time_str}
                  </span>
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55 }}>
                  <strong style={{ color: 'var(--ink)' }}>{capsule.latest_night.sender}：</strong>
                  {capsule.latest_night.content}
                </div>
              </div>
            )}

            {(capsule.top_words || []).length > 0 && (
              <div className="ai-card">
                <div className="ai-card-head">
                  <span className="ai-card-title">你们的高频默契词</span>
                </div>
                <div className="ai-chip-cloud">
                  {capsule.top_words.map((w) => (
                    <span key={w.word} className="ai-word-chip">
                      {w.word} <b className="tnum">{w.count}</b>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(capsule.photos || []).length > 0 && (
              <div className="ai-card" style={{ padding: '14px 10px 12px' }}>
                <div className="ai-card-head" style={{ padding: '0 6px' }}>
                  <span className="ai-card-title">时光照片墙（精选 {capsule.photos.length} 张）</span>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>点击直达</span>
                </div>
                <div className="media-grid" style={{ padding: '4px 2px 0' }}>
                  {capsule.photos.map((p) => (
                    <div
                      key={p.id}
                      className="media-grid-item"
                      onClick={() =>
                        onJumpToMessage(capsule.chat, capsule.chat_name, {
                          msg_id: p.id,
                          create_time: p.create_time,
                        })
                      }
                    >
                      <img src={apiUrl(`/api/media/img/${p.id}?thumb=1`)} loading="lazy" alt="" />
                      <span className="ai-photo-date tnum">{p.date}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   Feature 5: 个人数字镜像（自我复盘 + 按我的口吻帮写回复）
   ============================================================================ */
export function AiSelfMirrorPage({ chats, aiCfg, onBack, onOpenChatByWxid, onOpenAiConfig, onToast }) {
  const [mode, setMode] = useState('mirror'); // 'mirror' | 'reply'
  const [years, setYears] = useState([]);
  const [year, setYear] = useState(0);
  const [loading, setLoading] = useState(false);
  const [mirror, setMirror] = useState(null);
  const [reflection, setReflection] = useState('');
  const [reflectLoading, setReflectLoading] = useState(false);

  // 回复助手状态
  const [replyChat, setReplyChat] = useState('');
  const [incoming, setIncoming] = useState('');
  const [intent, setIntent] = useState('');
  const [drafts, setDrafts] = useState([]);
  const [draftLoading, setDraftLoading] = useState(false);

  const selectableChats = useMemo(
    () => (chats || []).filter((c) => c.wxid && !c.wxid.startsWith('gh_')).slice(0, 100),
    [chats]
  );

  useEffect(() => {
    api.statsYears().then((ys) => Array.isArray(ys) && setYears(ys)).catch(() => {});
  }, []);

  useEffect(() => {
    if (mode !== 'mirror') return;
    let alive = true;
    setLoading(true);
    setReflection('');
    api
      .selfMirror(year)
      .then((d) => alive && setMirror(d))
      .catch((e) => alive && onToast(`加载个人画像失败：${e.message}`))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [mode, year]);

  const runReflect = async () => {
    setReflectLoading(true);
    try {
      const res = await api.selfReflect(year);
      setReflection(res.reflection || '');
    } catch (e) {
      onToast(e.message || '生成复盘失败');
    } finally {
      setReflectLoading(false);
    }
  };

  const runReplyDraft = async () => {
    if (!incoming.trim()) {
      onToast('请先粘贴对方发来的消息');
      return;
    }
    setDraftLoading(true);
    try {
      const res = await api.replyDraft({
        chat: replyChat,
        incoming_text: incoming.trim(),
        intent: intent.trim(),
      });
      setDrafts(res.drafts || []);
    } catch (e) {
      onToast(e.message || '生成回复失败');
    } finally {
      setDraftLoading(false);
    }
  };

  return (
    <div className="modal-page">
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left center-align">
            <button className="icon-btn" onClick={onBack}>
              <ChevronLeft size={21} />
            </button>
            <span className="wx-header-title compact">个人数字镜像</span>
          </div>
          <div className="wx-header-right">
            <button className="icon-btn" onClick={onOpenAiConfig} title="AI 模型配置">
              <Settings2 size={18} />
            </button>
          </div>
        </div>
        <div style={{ padding: '2px 14px 10px' }}>
          <div className="seg-control" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button className={`seg-btn ${mode === 'mirror' ? 'active' : ''}`} onClick={() => setMode('mirror')}>
              自我复盘画像
            </button>
            <button className={`seg-btn ${mode === 'reply' ? 'active' : ''}`} onClick={() => setMode('reply')}>
              按我口吻帮写回复
            </button>
          </div>
        </div>
      </header>

      <div className="wx-body">
        <AiConfigBanner aiCfg={aiCfg} onOpenAiConfig={onOpenAiConfig} />

        {mode === 'mirror' && (
          <>
            <div className="pill-row" style={{ paddingTop: 10 }}>
              <button className={`pill ${year === 0 ? 'active' : ''}`} onClick={() => setYear(0)}>
                全部历史
              </button>
              {years.map((y) => (
                <button key={y} className={`pill ${year === y ? 'active' : ''}`} onClick={() => setYear(y)}>
                  {y} 年
                </button>
              ))}
            </div>

            {loading && <div className="empty-state">正在分析你发出的全部表达特征...</div>}

            {!loading && mirror && (
              <>
                <div className="kpi-grid">
                  <div className="kpi-card">
                    <div className="kpi-num">{(mirror.total_sent || 0).toLocaleString()}</div>
                    <div className="kpi-label">我发出的总消息</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-num accent">{mirror.avg_chars || 0} 字</div>
                    <div className="kpi-label">平均每条字数</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-num">{mirror.peak_hour}:00</div>
                    <div className="kpi-label">最活跃时段</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-num">{mirror.late_night_ratio}%</div>
                    <div className="kpi-label">凌晨发言占比</div>
                  </div>
                </div>

                <div className="ai-card">
                  <button className="wx-btn primary" disabled={reflectLoading} onClick={runReflect}>
                    <Sparkles size={16} />
                    {reflectLoading ? 'AI 正在深度复盘你的发言风格...' : 'AI 生成我的深度自我复盘'}
                  </button>
                  {reflection && (
                    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '0.5px solid var(--hairline)' }}>
                      <SimpleMarkdown text={reflection} />
                    </div>
                  )}
                </div>

                <div className="chart-card">
                  <div className="chart-title">我的 24 小时发言节律</div>
                  <div className="bar-chart" style={{ height: 92 }}>
                    {(mirror.hourly || []).map((v, i) => {
                      const max = Math.max(1, ...(mirror.hourly || [1]));
                      return (
                        <div key={i} className="bar-col">
                          <div className="bar-fill" style={{ height: `${Math.max(3, (v / max) * 100)}%` }} />
                          <span className="bar-lbl">{i % 4 === 0 ? i : ''}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {(mirror.quarters || []).length > 0 && (
                  <div className="ai-card">
                    <div className="ai-card-head">
                      <span className="ai-card-title">季度关注话题演变</span>
                    </div>
                    <div className="ai-evidence-list">
                      {mirror.quarters.map((q) => (
                        <div key={q.quarter} className="ai-evidence-item" style={{ cursor: 'default' }}>
                          <div className="ai-evidence-top">
                            <span className="ai-cite-badge">{q.quarter}</span>
                            <span className="ai-evidence-time tnum">{q.count.toLocaleString()} 条文本</span>
                          </div>
                          <div className="ai-chip-cloud" style={{ marginTop: 6 }}>
                            {(q.words || []).map((w) => (
                              <span key={w} className="ai-word-chip">{w}</span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(mirror.top_words || []).length > 0 && (
                  <div className="ai-card">
                    <div className="ai-card-head">
                      <span className="ai-card-title">我的高频口头禅 & 常用表情</span>
                    </div>
                    <div className="ai-chip-cloud">
                      {mirror.top_words.map((w) => (
                        <span key={w.word} className="ai-word-chip">
                          {w.word} <b className="tnum">{w.count}</b>
                        </span>
                      ))}
                    </div>
                    {(mirror.top_emojis || []).length > 0 && (
                      <div className="ai-chip-cloud" style={{ marginTop: 10 }}>
                        {mirror.top_emojis.map((e) => (
                          <span key={e.emoji} className="ai-word-chip">
                            {e.emoji} <b className="tnum">{e.count}</b>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(mirror.top_chats || []).length > 0 && (
                  <div className="chart-card">
                    <div className="chart-title">我最常倾诉 / 互动的 Top 10</div>
                    {mirror.top_chats.map((tc, i) => (
                      <div
                        key={tc.chat}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '9px 0',
                          borderBottom: '0.5px solid var(--hairline)',
                          cursor: 'pointer',
                        }}
                        onClick={() => onOpenChatByWxid(tc.chat, tc.name)}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: 10 }}>
                          <span style={{ color: i < 3 ? 'var(--accent)' : 'var(--ink-3)', fontWeight: 700, marginRight: 8 }}>
                            {i + 1}
                          </span>
                          {tc.name}
                        </span>
                        <span className="tnum" style={{ fontSize: 13, color: 'var(--ink-2)', flex: '0 0 auto' }}>
                          {tc.count.toLocaleString()} 条
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {mode === 'reply' && (
          <>
            <div className="ai-card">
              <div className="ai-card-head">
                <span className="ai-card-title">
                  <UserCheck size={16} color="var(--accent)" />
                  学习你真实的历史语气，生成高情商回复
                </span>
              </div>

              <div className="ai-sublabel">聊天对象（可选，选中后会专门模仿你平时对 TA 的口吻）</div>
              <select
                className="ai-select"
                style={{ width: '100%', marginBottom: 10 }}
                value={replyChat}
                onChange={(e) => setReplyChat(e.target.value)}
              >
                <option value="">通用口吻（综合我最近的表达习惯）</option>
                {selectableChats.map((c) => (
                  <option key={c.wxid} value={c.wxid}>
                    {c.display || c.name || c.wxid}
                  </option>
                ))}
              </select>

              <div className="ai-sublabel">对方发来的消息</div>
              <textarea
                className="ai-textarea"
                rows={3}
                value={incoming}
                onChange={(e) => setIncoming(e.target.value)}
                placeholder="粘贴对方刚发来的微信内容..."
              />

              <div className="ai-sublabel" style={{ marginTop: 10 }}>你想表达的大致意思（可选）</div>
              <input
                className="ai-input"
                value={intent}
                onChange={(e) => setIntent(e.target.value)}
                placeholder="例如：婉拒加班 / 约周末吃饭 / 礼貌催进度..."
              />

              <button
                className="wx-btn primary"
                style={{ marginTop: 12 }}
                disabled={draftLoading}
                onClick={runReplyDraft}
              >
                <MessageSquareText size={16} />
                {draftLoading ? '正在模仿你的口吻生成...' : '按我的口吻生成 3 条回复'}
              </button>
            </div>

            {drafts.length > 0 && (
              <div className="ai-card">
                <div className="ai-card-head">
                  <span className="ai-card-title">可直接复制发送的回复草稿</span>
                </div>
                <div className="ai-evidence-list">
                  {drafts.map((d, i) => (
                    <div key={i} className="ai-draft-card">
                      <div className="ai-evidence-top" style={{ marginBottom: 6 }}>
                        <span className="ai-cite-badge">{d.label || `方案 ${i + 1}`}</span>
                        <button
                          type="button"
                          className="ai-action-pill"
                          onClick={async () => {
                            const ok = await copyText(d.text || '');
                            onToast(ok ? '已复制回复草稿' : '复制失败');
                          }}
                        >
                          <Copy size={12} /> 复制
                        </button>
                      </div>
                      <div style={{ fontSize: 14.5, lineHeight: 1.55, color: 'var(--ink)' }}>{d.text}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
