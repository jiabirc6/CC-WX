import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  BarChart2,
  Calendar,
  ChevronLeft,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  MapPin,
  MoreHorizontal,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { api, apiUrl } from '../api';
import {
  copyText,
  fmtBytes,
  fmtDuration,
  fmtFullTime,
  fmtMsgDividerTime,
  msgPlainSummary,
  stripSenderPrefix,
} from '../utils';
import { cleanQuoteContent, replaceWeChatEmojis } from '../wechatEmoji';
import Avatar from './Avatar';

const SEARCH_TABS = [
  { key: 'all', label: '全部', kinds: '' },
  { key: 'img', label: '图片', kinds: '3' },
  { key: 'video', label: '视频', kinds: '43,62' },
  { key: 'file', label: '文件', kinds: '49' },
  { key: 'voice', label: '语音', kinds: '34' },
  { key: 'date', label: '按日期', kinds: 'date' },
];

function renderLinks(text) {
  if (!text) return null;
  const normalized = replaceWeChatEmojis(text);
  const parts = String(normalized).split(/(https?:\/\/[^\s<>"']+)/g);
  return parts.map((p, idx) =>
    /^https?:\/\//.test(p) ? (
      <a
        key={idx}
        href={p}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        {p}
      </a>
    ) : (
      <React.Fragment key={idx}>{p}</React.Fragment>
    )
  );
}

export default function ChatDetailView({
  chat,
  jumpTarget,
  isPinned,
  favorites,
  asrEnabled = false,
  asrLang = 'zh',
  onBack,
  onTogglePin,
  onHideChat,
  onToggleFavorite,
  onToast,
}) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(true);
  const [isHistorical, setIsHistorical] = useState(false);
  const [flashId, setFlashId] = useState(0);

  // 语音播放（倍速 + 连播）
  const audioRef = useRef(null);
  const [playingVoiceId, setPlayingVoiceId] = useState(0);
  const [voiceSpeed, setVoiceSpeed] = useState(1);

  // 微信语音气泡本地转文字（TinyASR）
  const [voiceTexts, setVoiceTexts] = useState({}); // msgId -> { text, loading, error, elapsed_ms }
  const fetchedCacheIdsRef = useRef(new Set());

  useEffect(() => {
    setVoiceTexts({});
    fetchedCacheIdsRef.current = new Set();
  }, [chat?.wxid]);

  useEffect(() => {
    if (!asrEnabled || !messages.length) return;
    const voiceIds = messages
      .filter((m) => m.msg_type === 34 && !fetchedCacheIdsRef.current.has(m.id))
      .map((m) => m.id);
    if (!voiceIds.length) return;
    voiceIds.forEach((id) => fetchedCacheIdsRef.current.add(id));
    api
      .voiceTranscriptCache(voiceIds)
      .then((res) => {
        const items = res?.items || {};
        const keys = Object.keys(items);
        if (!keys.length) return;
        setVoiceTexts((prev) => {
          const next = { ...prev };
          for (const k of keys) {
            next[Number(k)] = { text: items[k].text, loading: false, error: '', elapsed_ms: items[k].elapsed_ms };
          }
          return next;
        });
      })
      .catch(() => {});
  }, [asrEnabled, messages]);

  const handleTranscribeVoice = useCallback(
    async (msgId, force = false) => {
      setVoiceTexts((prev) => ({
        ...prev,
        [msgId]: { ...(prev[msgId] || {}), loading: true, error: '' },
      }));
      try {
        const res = await api.transcribeVoice(msgId, { lang: asrLang, force: force ? 1 : 0 });
        setVoiceTexts((prev) => ({
          ...prev,
          [msgId]: { text: res.text || '', loading: false, error: '', elapsed_ms: res.elapsed_ms || 0 },
        }));
      } catch (e) {
        setVoiceTexts((prev) => ({
          ...prev,
          [msgId]: { ...(prev[msgId] || {}), loading: false, error: e.message || '转写失败' },
        }));
        onToast(`语音转文字失败：${e.message}`);
      }
    },
    [asrLang, onToast]
  );

  // 图片灯箱 & 视频播放
  const [lightboxIdx, setLightboxIdx] = useState(-1);
  const [zoomScale, setZoomScale] = useState(1);
  const touchStartRef = useRef(null);
  const [videoId, setVideoId] = useState(0);

  // 弹层：消息长按菜单 / 会话搜索 / 会话信息抽屉 / 单聊统计 / 合并转发详情
  const [menuMsg, setMenuMsg] = useState(null);
  const [showSearch, setShowSearch] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [richDetail, setRichDetail] = useState(null);
  const [richLoading, setRichLoading] = useState(false);
  const [obRedact, setObRedact] = useState(true);
  const [obCopying, setObCopying] = useState(false);

  const openRichDetail = async (msg) => {
    setRichLoading(true);
    setRichDetail({ loading: true, title: msg?.media?.title || '消息详情' });
    try {
      const res = await api.messageDetail(msg.id);
      setRichDetail({ loading: false, ...res });
    } catch (e) {
      setRichDetail(null);
      onToast?.(`解析详情失败：${e.message}`);
    } finally {
      setRichLoading(false);
    }
  };

  const handleCopyObsidian = async () => {
    setObCopying(true);
    try {
      const res = await api.exportObsidian(chat.wxid, { limit: 600, redact: obRedact ? 1 : 0 });
      const ok = await copyText(res.markdown || '');
      onToast?.(ok ? `已复制 ${res.count} 条 Obsidian 笔记${obRedact ? '（已自动脱敏）' : ''}` : '复制失败，请点下载 .md');
    } catch (e) {
      onToast?.(`导出失败：${e.message}`);
    } finally {
      setObCopying(false);
    }
  };
  const [chatStats, setChatStats] = useState(null);

  // 会话内搜索状态
  const [csTab, setCsTab] = useState('all');
  const [csQuery, setCsQuery] = useState('');
  const [csRows, setCsRows] = useState([]);
  const [csTotal, setCsTotal] = useState(0);
  const [csLoading, setCsLoading] = useState(false);
  const [csDays, setCsDays] = useState([]);

  const scrollRef = useRef(null);
  const longPressRef = useRef(null);

  const favIds = useMemo(() => new Set((favorites || []).map((f) => f.msg_id)), [favorites]);
  const imageIds = useMemo(() => messages.filter((m) => m.msg_type === 3).map((m) => m.id), [messages]);
  const isGroup = chat.kind === 'chatroom' || (chat.wxid || '').endsWith('@chatroom');
  const chatName = chat.display || chat.name || chat.wxid;

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  }, []);

  const scrollToMsg = useCallback((mid) => {
    setTimeout(() => {
      const el = scrollRef.current?.querySelector(`[data-mid="${mid}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setFlashId(mid);
        setTimeout(() => setFlashId(0), 2200);
      }
    }, 80);
  }, []);

  // 首次加载或跳转加载
  const loadInitial = useCallback(async (target) => {
    setLoading(true);
    try {
      if (target?.create_time) {
        const rows = await api.messages(chat.wxid, { around: target.create_time + 120, limit: 80 });
        setMessages(rows);
        setHasOlder(rows.length >= 60);
        setIsHistorical(true);
        if (target.msg_id) {
          scrollToMsg(target.msg_id);
        } else {
          scrollToBottom();
        }
      } else {
        const rows = await api.messages(chat.wxid, { limit: 60 });
        setMessages(rows);
        setHasOlder(rows.length >= 60);
        setIsHistorical(false);
        scrollToBottom();
      }
    } catch (e) {
      onToast(`加载消息失败：${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [chat.wxid, onToast, scrollToBottom, scrollToMsg]);

  useEffect(() => {
    loadInitial(jumpTarget);
  }, [loadInitial, jumpTarget]);

  // 清理语音播放
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  // 向上滚动加载更早消息
  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasOlder || messages.length === 0) return;
    const firstSeq = messages[0]?.seq;
    if (!firstSeq) return;
    setLoadingOlder(true);
    const el = scrollRef.current;
    const prevHeight = el ? el.scrollHeight : 0;
    try {
      const older = await api.messages(chat.wxid, { before: firstSeq, limit: 60 });
      if (!older.length) {
        setHasOlder(false);
      } else {
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...older.filter((m) => !seen.has(m.id)), ...prev];
        });
        setHasOlder(older.length >= 60);
        requestAnimationFrame(() => {
          if (el) {
            el.scrollTop = el.scrollHeight - prevHeight + el.scrollTop;
          }
        });
      }
    } catch {
      // ignore
    } finally {
      setLoadingOlder(false);
    }
  }, [chat.wxid, hasOlder, loadingOlder, messages]);

  // 历史跳转后，向下滚动加载更新消息
  const loadNewer = useCallback(async () => {
    if (!isHistorical || loadingOlder || messages.length === 0) return;
    const lastSeq = messages[messages.length - 1]?.seq;
    if (!lastSeq) return;
    setLoadingOlder(true);
    try {
      const newer = await api.messagesAfter(chat.wxid, lastSeq, 60);
      if (!newer.length) {
        setIsHistorical(false);
      } else {
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...newer.filter((m) => !seen.has(m.id))];
        });
        if (newer.length < 60) setIsHistorical(false);
      }
    } catch {
      // ignore
    } finally {
      setLoadingOlder(false);
    }
  }, [chat.wxid, isHistorical, loadingOlder, messages]);

  const handleScroll = (e) => {
    const el = e.currentTarget;
    if (el.scrollTop < 120 && hasOlder && !loadingOlder) {
      loadOlder();
    } else if (isHistorical && el.scrollHeight - el.scrollTop - el.clientHeight < 120 && !loadingOlder) {
      loadNewer();
    }
  };

  // 语音播放 + 自动连播下一条语音
  const playVoice = useCallback((msgId) => {
    if (playingVoiceId === msgId && audioRef.current) {
      audioRef.current.pause();
      setPlayingVoiceId(0);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(apiUrl(`/api/media/voice/${msgId}`));
    audio.playbackRate = voiceSpeed;
    audioRef.current = audio;
    setPlayingVoiceId(msgId);
    audio.onended = () => {
      setPlayingVoiceId(0);
      // 自动查找紧邻的下一条语音连播
      const idx = messages.findIndex((m) => m.id === msgId);
      if (idx >= 0) {
        for (let i = idx + 1; i < Math.min(messages.length, idx + 4); i++) {
          if (messages[i].msg_type === 34) {
            playVoice(messages[i].id);
            break;
          }
        }
      }
    };
    audio.onerror = () => {
      setPlayingVoiceId(0);
      onToast('该语音文件暂不可播放或未随备份保存');
    };
    audio.play().catch(() => {
      setPlayingVoiceId(0);
      onToast('无法播放语音');
    });
  }, [messages, onToast, playingVoiceId, voiceSpeed]);

  const cycleVoiceSpeed = () => {
    const next = voiceSpeed === 1 ? 1.5 : voiceSpeed === 1.5 ? 2 : 1;
    setVoiceSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  // 会话内搜索执行
  useEffect(() => {
    if (!showSearch) return;
    if (csTab === 'date') {
      if (csDays.length === 0) {
        setCsLoading(true);
        api
          .messageDays(chat.wxid, 800)
          .then((d) => setCsDays(Array.isArray(d) ? d : []))
          .catch(() => setCsDays([]))
          .finally(() => setCsLoading(false));
      }
      return;
    }
    const tabObj = SEARCH_TABS.find((t) => t.key === csTab);
    const kinds = tabObj?.kinds || '';
    if (!kinds && !csQuery.trim()) {
      setCsRows([]);
      setCsTotal(0);
      return;
    }
    let alive = true;
    setCsLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.chatSearch(chat.wxid, {
          q: csQuery.trim(),
          kinds,
          limit: 120,
        });
        let rows = res.rows || [];
        // 文件标签过滤 app_type=6
        if (csTab === 'file') {
          rows = rows.filter((r) => String(r.media?.app_type || '') === '6');
        }
        if (alive) {
          setCsRows(rows);
          setCsTotal(csTab === 'file' ? rows.length : res.total || rows.length);
        }
      } catch {
        if (alive) setCsRows([]);
      } finally {
        if (alive) setCsLoading(false);
      }
    }, 240);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [showSearch, csTab, csQuery, chat.wxid, csDays.length]);

  const jumpToDate = async (dayStr) => {
    const endTs = Math.floor(new Date(`${dayStr}T23:59:59`).getTime() / 1000);
    setShowSearch(false);
    await loadInitial({ create_time: endTs });
    onToast(`已定位到 ${dayStr}`);
  };

  const jumpToHit = async (m) => {
    setShowSearch(false);
    await loadInitial({ msg_id: m.id, create_time: m.create_time });
  };

  const openChatStatsPanel = async () => {
    setShowInfo(false);
    try {
      const data = await api.statsChat(chat.wxid);
      setChatStats(data);
    } catch (e) {
      onToast(`获取统计失败：${e.message}`);
    }
  };

  const startLongPress = (m) => {
    longPressRef.current = setTimeout(() => setMenuMsg(m), 520);
  };
  const cancelLongPress = () => {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };

  // 灯箱左右滑手势
  const onLightboxTouchStart = (e) => {
    if (e.touches.length === 1) {
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };
  const onLightboxTouchEnd = (e) => {
    if (!touchStartRef.current || zoomScale > 1.05) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    if (dx > 60 && lightboxIdx > 0) {
      setLightboxIdx((i) => i - 1);
      setZoomScale(1);
    } else if (dx < -60 && lightboxIdx < imageIds.length - 1) {
      setLightboxIdx((i) => i + 1);
      setZoomScale(1);
    }
    touchStartRef.current = null;
  };

  const renderBubble = (m) => {
    const t = m.msg_type;
    const media = m.media || {};
    const cleanText = stripSenderPrefix(m.content, m.sender);

    if (t === 3) {
      const idx = imageIds.indexOf(m.id);
      return (
        <div
          className="media-wrap"
          onClick={() => {
            if (idx >= 0) {
              setLightboxIdx(idx);
              setZoomScale(1);
            }
          }}
        >
          <img
            loading="lazy"
            src={apiUrl(`/api/media/img/${m.id}?thumb=1`)}
            alt="图片"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
              if (e.currentTarget.nextSibling) e.currentTarget.nextSibling.style.display = 'block';
            }}
          />
          <div className="media-fallback" style={{ display: 'none' }}>[图片未随备份保存]</div>
        </div>
      );
    }

    if (t === 34) {
      const dur = media.duration_ms || 0;
      const sec = Math.max(1, Math.round(dur / 1000));
      const widthPx = Math.min(210, 74 + sec * 3.5);
      const playing = playingVoiceId === m.id;
      const vt = voiceTexts[m.id];
      return (
        <div className="voice-msg-col">
          <div className="voice-msg-row">
            <div
              className={`bubble voice-bubble ${playing ? 'playing' : ''}`}
              style={{ width: widthPx }}
              onClick={() => playVoice(m.id)}
            >
              <span className="voice-waves">
                <i />
                <i />
                <i />
              </span>
              <span style={{ fontSize: 13.5 }}>{fmtDuration(dur)}</span>
            </div>
            {asrEnabled && (
              <button
                type="button"
                className={`voice-asr-btn ${vt?.text ? 'done' : ''}`}
                disabled={Boolean(vt?.loading)}
                title={vt?.text ? '重新转文字' : '本地 TinyASR 转文字'}
                onClick={(e) => {
                  e.stopPropagation();
                  handleTranscribeVoice(m.id, Boolean(vt?.text));
                }}
              >
                {vt?.loading ? <RefreshCw size={12} className="spin" /> : '文'}
              </button>
            )}
          </div>
          {asrEnabled && (vt?.text || vt?.loading || vt?.error) && (
            <div
              className="voice-transcript-card"
              onClick={async (e) => {
                e.stopPropagation();
                if (vt?.text) {
                  const ok = await copyText(vt.text);
                  onToast(ok ? '已复制语音文字' : '复制失败');
                }
              }}
            >
              {vt.loading ? (
                <span style={{ color: 'var(--ink-3)' }}>本地 TinyASR 识别中...</span>
              ) : vt.error ? (
                <span style={{ color: 'var(--danger)' }}>{vt.error}</span>
              ) : (
                <span>{vt.text}</span>
              )}
            </div>
          )}
        </div>
      );
    }

    if (t === 43 || t === 62) {
      return (
        <div className="media-wrap" onClick={() => setVideoId(m.id)}>
          <img
            loading="lazy"
            src={apiUrl(`/api/media/video-thumb/${m.id}`)}
            alt="视频"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
          <div className="video-badge-play">
            <Play size={34} fill="rgba(255,255,255,0.9)" />
          </div>
          {media.duration_ms ? <span className="video-badge-dur">{fmtDuration(media.duration_ms)}</span> : null}
        </div>
      );
    }

    if (t === 47) {
      return (
        <div>
          <img
            className="emoji-img"
            loading="lazy"
            src={apiUrl(`/api/media/emoji/${m.id}`)}
            alt="表情"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
              if (e.currentTarget.nextSibling) e.currentTarget.nextSibling.style.display = 'block';
            }}
          />
          <div className="media-fallback" style={{ display: 'none' }}>[动画表情]</div>
        </div>
      );
    }

    if (t === 48) {
      return (
        <div className="card-msg">
          <div className="card-msg-body">
            <div className="card-msg-icon"><MapPin size={20} /></div>
            <div style={{ minWidth: 0 }}>
              <div className="card-msg-title">{media.label || '位置分享'}</div>
              <div className="card-msg-des">{[media.x, media.y].filter(Boolean).join(', ')}</div>
            </div>
          </div>
          <div className="card-msg-foot"><span>位置</span></div>
        </div>
      );
    }

    if (t === 42) {
      return (
        <div className="card-msg">
          <div className="card-msg-body">
            <div className="card-msg-icon"><User size={20} /></div>
            <div style={{ minWidth: 0 }}>
              <div className="card-msg-title">{media.nickname || '个人名片'}</div>
              <div className="card-msg-des">微信名片</div>
            </div>
          </div>
          <div className="card-msg-foot"><span>个人名片</span></div>
        </div>
      );
    }

    if (t === 49 || media.kind === 'app' || media.app_type) {
      const at = String(media.app_type || '');
      if (at === '57') {
        const replyText = media.title || cleanText.replace(/^\[引用[^\]]*\]\s*[^\n]*\n?/, '').trim();
        const qContent = cleanQuoteContent(media.quote_content || '');
        const hasQuote = Boolean(media.quote_name || qContent);
        return (
          <div className="bubble">
            <div className="quote-reply-text">{renderLinks(replyText || '[引用消息]')}</div>
            {hasQuote && (
              <div className="quote-box">
                {media.quote_name ? <strong>{media.quote_name}：</strong> : null}
                {qContent || '[消息]'}
              </div>
            )}
          </div>
        );
      }
      if (at === '2001' || at === '2003') {
        return (
          <div className="card-msg redpacket" onClick={() => openRichDetail(m)}>
            <div className="card-msg-body">
              <div style={{ fontSize: 28 }}>🧧</div>
              <div style={{ minWidth: 0 }}>
                <div className="card-msg-title">{media.title || '恭喜发财，大吉大利'}</div>
                <div className="card-msg-des">微信红包 · 点击查看详情</div>
              </div>
            </div>
            <div className="card-msg-foot"><span>微信红包</span></div>
          </div>
        );
      }
      if (at === '2000') {
        return (
          <div className="card-msg transfer" onClick={() => openRichDetail(m)}>
            <div className="card-msg-body">
              <div style={{ fontSize: 26 }}>💰</div>
              <div style={{ minWidth: 0 }}>
                <div className="card-msg-title">{media.title || '微信转账'}</div>
                <div className="card-msg-des">点击查看转账备注与状态</div>
              </div>
            </div>
            <div className="card-msg-foot"><span>微信转账</span></div>
          </div>
        );
      }
      if (at === '6') {
        return (
          <div
            className="card-msg"
            onClick={() => window.open(apiUrl(`/api/media/file/${m.id}`), '_blank')}
          >
            <div className="card-msg-body">
              <div className="card-msg-icon"><FileText size={20} /></div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="card-msg-title">{media.file_name || media.title || '文件'}</div>
                <div className="card-msg-des">{media.file_size ? fmtBytes(media.file_size) : '点击下载'}</div>
              </div>
            </div>
            <div className="card-msg-foot">
              <span>文件</span>
              <Download size={13} />
            </div>
          </div>
        );
      }
      if (at === '19') {
        return (
          <div className="card-msg" onClick={() => openRichDetail(m)}>
            <div className="card-msg-body">
              <div className="card-msg-icon"><FolderOpen size={20} /></div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="card-msg-title">{media.title || '合并转发的聊天记录'}</div>
                <div className="card-msg-des">点击展开查看完整聊天记录 ›</div>
              </div>
            </div>
            <div className="card-msg-foot">
              <span>聊天记录</span>
              <ExternalLink size={12} />
            </div>
          </div>
        );
      }
      if (media.url || at === '33' || at === '36' || at === '5') {
        return (
          <div
            className="card-msg"
            onClick={() => (media.url ? window.open(media.url, '_blank') : openRichDetail(m))}
          >
            <div className="card-msg-body">
              <div className="card-msg-icon"><Link2 size={20} /></div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="card-msg-title">{media.title || media.url || (at === '33' || at === '36' ? '微信小程序卡片' : '分享链接')}</div>
                <div className="card-msg-des">{media.des || '点击查看卡片详情'}</div>
              </div>
            </div>
            <div className="card-msg-foot">
              <span>{at === '33' || at === '36' ? '小程序' : '链接'}</span>
              <ExternalLink size={12} />
            </div>
          </div>
        );
      }
    }

    return <div className="bubble">{renderLinks(cleanText || '[消息]')}</div>;
  };

  return (
    <div className="chat-page">
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left center-align">
            <button className="icon-btn" onClick={onBack} title="返回">
              <ChevronLeft size={21} />
            </button>
            <span className="wx-header-title compact">{chatName}</span>
            {isGroup && chat.member_count > 0 && (
              <span className="wx-header-sub">({chat.member_count})</span>
            )}
          </div>
          <div className="wx-header-actions">
            <button className="icon-btn" onClick={() => setShowSearch(true)} title="查找聊天记录">
              <Search size={18} />
            </button>
            <button className="icon-btn" onClick={() => setShowInfo(true)} title="聊天信息">
              <MoreHorizontal size={19} />
            </button>
          </div>
        </div>
      </header>

      {playingVoiceId > 0 && (
        <div className="voice-player-bar">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--wx-green)' }}>
            <Volume2 size={16} /> 正在播放语音（自动连播）
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button className="voice-speed-btn" onClick={cycleVoiceSpeed}>
              {voiceSpeed}x
            </button>
            <button
              className="icon-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => {
                audioRef.current?.pause();
                setPlayingVoiceId(0);
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      <div className="msg-scroll" ref={scrollRef} onScroll={handleScroll}>
        {loading && <div className="empty-state">加载聊天记录中...</div>}

        {!loading && hasOlder && (
          <div className="load-more-tip" onClick={loadOlder}>
            {loadingOlder ? '正在加载更早消息...' : '上拉加载更早消息'}
          </div>
        )}
        {!loading && !hasOlder && messages.length > 0 && (
          <div className="load-more-tip">已加载全部历史消息</div>
        )}

        {messages.map((m, idx) => {
          const prev = idx > 0 ? messages[idx - 1] : null;
          const showTime = !prev || Math.abs((m.create_time || 0) - (prev.create_time || 0)) > 300;
          const isSys = m.msg_type === 10000 || m.msg_type === 10002 || m.msg_type === 50;
          const isSelf = !!m.is_send;
          const senderLabel = !isSelf && isGroup ? m.sender_name || m.sender : '';
          const avKey = isSelf ? '__me__' : m.sender || chat.wxid;
          const avName = isSelf ? '我' : senderLabel || chatName;

          return (
            <React.Fragment key={m.id}>
              {showTime && m.create_time > 0 && (
                <div className="time-divider">
                  <span>{fmtMsgDividerTime(m.create_time)}</span>
                </div>
              )}
              {isSys ? (
                <div className="sys-msg" data-mid={m.id}>
                  <span>{stripSenderPrefix(m.content, m.sender)}</span>
                </div>
              ) : (
                <div
                  className={`msg-row ${isSelf ? 'self' : ''} ${flashId === m.id ? 'flash' : ''}`}
                  data-mid={m.id}
                  onTouchStart={() => startLongPress(m)}
                  onTouchEnd={cancelLongPress}
                  onTouchMove={cancelLongPress}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setMenuMsg(m);
                  }}
                >
                  <Avatar
                    wxid={avKey}
                    name={avName}
                    size="sm"
                    style={isSelf ? { background: '#07C160' } : undefined}
                  />
                  <div className="msg-col">
                    {senderLabel && <div className="msg-sender">{senderLabel}</div>}
                    {renderBubble(m)}
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {isHistorical && (
        <button className="jump-latest-btn" onClick={() => loadInitial(null)}>
          <ArrowDown size={15} /> 回到最新消息
        </button>
      )}

      {/* 消息长按操作菜单 */}
      {menuMsg && (
        <div className="sheet-mask" onClick={() => setMenuMsg(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-title">{fmtFullTime(menuMsg.create_time)}</div>
            <button
              className="sheet-btn"
              onClick={() => {
                const txt = msgPlainSummary(menuMsg);
                navigator.clipboard?.writeText(txt).catch(() => {});
                onToast('已复制到剪贴板');
                setMenuMsg(null);
              }}
            >
              复制内容
            </button>
            <button
              className="sheet-btn"
              onClick={() => {
                onToggleFavorite({
                  msg_id: menuMsg.id,
                  chat: chat.wxid,
                  chat_name: chatName,
                  sender_name: menuMsg.is_send ? '我' : menuMsg.sender_name || chatName,
                  content: msgPlainSummary(menuMsg),
                  msg_type: menuMsg.msg_type,
                  create_time: menuMsg.create_time,
                  saved_at: Math.floor(Date.now() / 1000),
                });
                setMenuMsg(null);
              }}
            >
              {favIds.has(menuMsg.id) ? '取消收藏' : '⭐ 收藏该消息'}
            </button>
            <button className="sheet-btn cancel" onClick={() => setMenuMsg(null)}>
              取消
            </button>
          </div>
        </div>
      )}

      {/* 会话内查找（关键词 / 媒体九宫格 / 日期跳转） */}
      {showSearch && (
        <div className="modal-page">
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left">
                <button className="icon-btn" onClick={() => setShowSearch(false)}>
                  <ChevronLeft size={24} />
                </button>
                <span className="wx-header-title">查找聊天内容</span>
              </div>
            </div>
            {csTab !== 'date' && (
              <div className="wx-search-wrap" style={{ paddingTop: 0 }}>
                <div className="wx-search-box">
                  <Search size={16} color="#999" />
                  <input
                    value={csQuery}
                    onChange={(e) => setCsQuery(e.target.value)}
                    placeholder={`在「${chatName}」中搜索`}
                    autoFocus
                  />
                  {csQuery && (
                    <button className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => setCsQuery('')}>
                      <X size={15} />
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="pill-row">
              {SEARCH_TABS.map((t) => (
                <button
                  key={t.key}
                  className={`pill ${csTab === t.key ? 'active' : ''}`}
                  onClick={() => setCsTab(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </header>

          <div className="wx-body">
            {csLoading && <div className="empty-state">查找中...</div>}

            {!csLoading && csTab === 'date' && (
              <div style={{ padding: 12 }}>
                <div style={{ fontSize: 12.5, color: 'var(--wx-text-2)', marginBottom: 10 }}>
                  共 {csDays.length} 天有聊天记录，点击任意日期直达：
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {csDays.map((d) => (
                    <button
                      key={d}
                      className="pill"
                      style={{ background: 'var(--wx-surface)', color: 'var(--wx-text)', border: '0.5px solid var(--wx-border)' }}
                      onClick={() => jumpToDate(d)}
                    >
                      <Calendar size={12} style={{ marginRight: 4, verticalAlign: -1 }} />
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!csLoading && (csTab === 'img' || csTab === 'video') && (
              <>
                <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--wx-text-2)' }}>
                  共 {csTotal} 条{csTab === 'img' ? '图片' : '视频'}（点击定位到聊天上下文）
                </div>
                <div className="media-grid">
                  {csRows.map((r) => (
                    <div key={r.id} className="media-grid-item" onClick={() => jumpToHit(r)}>
                      <img
                        loading="lazy"
                        src={
                          csTab === 'img'
                            ? apiUrl(`/api/media/img/${r.id}?thumb=1`)
                            : apiUrl(`/api/media/video-thumb/${r.id}`)
                        }
                        alt=""
                      />
                      {csTab === 'video' && (
                        <div className="video-badge-play">
                          <Play size={22} fill="#fff" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {!csLoading && csTab !== 'date' && csTab !== 'img' && csTab !== 'video' && (
              <>
                {csRows.length === 0 ? (
                  <div className="empty-state">
                    {csQuery.trim() || csTab !== 'all' ? '未找到匹配记录' : '输入关键词，或切换上方标签浏览媒体/日期'}
                  </div>
                ) : (
                  <div className="chat-list">
                    <div style={{ padding: '8px 14px', fontSize: 12, color: 'var(--wx-text-2)' }}>
                      找到 {csTotal} 条结果
                    </div>
                    {csRows.map((r) => (
                      <div key={r.id} className="chat-item" onClick={() => jumpToHit(r)}>
                        <div className="chat-item-main">
                          <div className="chat-item-top">
                            <span style={{ fontSize: 13.5, fontWeight: 500 }}>
                              {r.is_send ? '我' : r.sender_name || chatName}
                            </span>
                            <span className="chat-item-time">{fmtFullTime(r.create_time)}</span>
                          </div>
                          <div className="chat-item-preview" style={{ whiteSpace: 'normal', WebkitLineClamp: 2 }}>
                            {msgPlainSummary(r)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* 聊天信息抽屉 (...) */}
      {showInfo && (
        <div className="modal-page">
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left">
                <button className="icon-btn" onClick={() => setShowInfo(false)}>
                  <ChevronLeft size={24} />
                </button>
                <span className="wx-header-title">聊天信息</span>
              </div>
            </div>
          </header>
          <div className="wx-body">
            <div
              style={{
                background: 'var(--wx-surface)',
                padding: '18px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <Avatar wxid={chat.wxid} name={chatName} size="lg" isGroup={isGroup} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 18, fontWeight: 600 }}>{chatName}</div>
                <div style={{ fontSize: 12.5, color: 'var(--wx-text-2)', marginTop: 4 }}>
                  共 {(chat.msg_count || 0).toLocaleString()} 条聊天记录
                </div>
              </div>
            </div>

            <div className="wx-group">
              <div
                className="wx-cell no-icon"
                onClick={() => {
                  setShowInfo(false);
                  setShowSearch(true);
                }}
              >
                <span className="wx-cell-title">查找聊天内容（图片/视频/文件/日期）</span>
                <span className="wx-cell-value">›</span>
              </div>
              <div className="wx-cell no-icon" onClick={openChatStatsPanel}>
                <span className="wx-cell-title">本会话聊天统计</span>
                <span className="wx-cell-value"><BarChart2 size={16} /></span>
              </div>
            </div>

            <div className="wx-group">
              <div className="wx-cell no-icon" onClick={() => onTogglePin(chat.wxid)}>
                <span className="wx-cell-title">置顶聊天</span>
                <button className={`wx-switch ${isPinned ? 'on' : ''}`} />
              </div>
              <div
                className="wx-cell no-icon"
                onClick={() => {
                  setShowInfo(false);
                  onHideChat(chat);
                  onBack();
                }}
              >
                <span className="wx-cell-title" style={{ color: 'var(--wx-danger)' }}>
                  隐藏该会话（加入排除名单）
                </span>
              </div>
            </div>

            <div className="wx-group">
              <div style={{ padding: '12px 16px 4px', fontSize: 12.5, color: 'var(--wx-text-2)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={14} color="var(--accent)" />
                <span>一键归档到 Obsidian（带 YAML Frontmatter）</span>
              </div>
              <div className="switch-row" style={{ padding: '6px 16px' }}>
                <span style={{ fontSize: 13 }}>隐私自动脱敏（手机号/身份证/银行卡/验证码）</span>
                <button
                  type="button"
                  className={`wx-switch ${obRedact ? 'on' : ''}`}
                  onClick={() => setObRedact((v) => !v)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: '6px 16px 14px' }}>
                <button
                  className="wx-btn primary"
                  style={{ height: 38, fontSize: 13 }}
                  disabled={obCopying}
                  onClick={handleCopyObsidian}
                >
                  <Copy size={14} /> {obCopying ? '生成中...' : '复制 Obsidian 笔记'}
                </button>
                <button
                  className="wx-btn secondary"
                  style={{ height: 38, fontSize: 13 }}
                  onClick={() =>
                    window.open(
                      apiUrl(
                        `/api/export/obsidian?chat=${encodeURIComponent(chat.wxid)}&limit=1000&redact=${obRedact ? 1 : 0}&download=1`
                      ),
                      '_blank'
                    )
                  }
                >
                  <Download size={14} /> 下载 .md 文件
                </button>
              </div>
            </div>

            <div className="wx-group">
              <div style={{ padding: '12px 16px 4px', fontSize: 12.5, color: 'var(--wx-text-2)' }}>
                导出本会话原始聊天记录
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, padding: '8px 16px 14px' }}>
                {['html', 'txt', 'md', 'csv'].map((fmt) => (
                  <button
                    key={fmt}
                    className="wx-btn secondary"
                    onClick={() =>
                      window.open(
                        apiUrl(`/api/export/chat?chat=${encodeURIComponent(chat.wxid)}&fmt=${fmt}`),
                        '_blank'
                      )
                    }
                  >
                    {fmt.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 合并转发 / 转账 / 卡片深度详情弹窗 */}
      {richDetail && (
        <div className="sheet-mask" onClick={() => setRichDetail(null)}>
          <div
            className="sheet-panel record-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="record-sheet-head">
              <strong>
                {richDetail.detail?.record?.title ||
                  richDetail.detail?.title ||
                  richDetail.title ||
                  '卡片详情'}
              </strong>
              <button className="icon-btn" onClick={() => setRichDetail(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="record-sheet-body">
              {richLoading || richDetail.loading ? (
                <div className="empty-state" style={{ padding: '32px 0' }}>正在解析原始消息...</div>
              ) : richDetail.detail?.record?.items?.length > 0 ? (
                <div className="record-items">
                  <div className="record-meta">
                    共 {richDetail.detail.record.count} 条合并转发记录
                  </div>
                  {richDetail.detail.record.items.map((it, idx) => (
                    <div key={idx} className="record-item">
                      <div className="record-item-top">
                        <strong>{it.sender}</strong>
                        <span>{it.time}</span>
                      </div>
                      <div className="record-item-txt">
                        {renderLinks(it.text || it.title || '[消息]')}
                      </div>
                      {it.link && (
                        <a
                          href={it.link}
                          target="_blank"
                          rel="noreferrer"
                          className="record-item-link"
                        >
                          <ExternalLink size={12} /> 打开链接
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              ) : richDetail.detail?.transfer ? (
                <div className="record-card-box">
                  <div style={{ fontSize: 24, fontWeight: 750, color: 'var(--accent)', marginBottom: 6 }}>
                    {richDetail.detail.transfer.fee_desc || richDetail.detail.transfer.wishing || '微信支付'}
                  </div>
                  <div style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.7 }}>
                    <div>状态：{richDetail.detail.transfer.status_text}</div>
                    {richDetail.detail.transfer.pay_memo && (
                      <div>备注：{richDetail.detail.transfer.pay_memo}</div>
                    )}
                    {richDetail.detail.transfer.wishing && (
                      <div>祝福语：{richDetail.detail.transfer.wishing}</div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="record-card-box">
                  <div style={{ fontSize: 15, fontWeight: 650, marginBottom: 6 }}>
                    {richDetail.detail?.title || richDetail.media?.title || '卡片内容'}
                  </div>
                  {(richDetail.detail?.des || richDetail.media?.des || richDetail.content) && (
                    <div style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                      {richDetail.detail?.des || richDetail.media?.des || richDetail.content}
                    </div>
                  )}
                  {richDetail.detail?.source_name && (
                    <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 8 }}>
                      来源：{richDetail.detail.source_name}
                    </div>
                  )}
                  {(richDetail.detail?.url || richDetail.media?.url) && (
                    <button
                      className="wx-btn primary"
                      style={{ marginTop: 12, height: 38 }}
                      onClick={() => window.open(richDetail.detail?.url || richDetail.media?.url, '_blank')}
                    >
                      <ExternalLink size={14} /> 打开原链接
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 单聊统计弹窗 */}
      {chatStats && (
        <div className="sheet-mask" onClick={() => setChatStats(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()} style={{ padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong>{chatName} · {chatStats.year} 年统计</strong>
              <button className="icon-btn" onClick={() => setChatStats(null)}><X size={18} /></button>
            </div>
            <div className="kpi-grid" style={{ padding: 0, marginBottom: 12 }}>
              <div className="kpi-card">
                <div className="kpi-num">{(chatStats.total || 0).toLocaleString()}</div>
                <div className="kpi-label">本年消息总数</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-num">{(chatStats.sent || 0).toLocaleString()} / {(chatStats.recv || 0).toLocaleString()}</div>
                <div className="kpi-label">我发出 / 对方发</div>
              </div>
            </div>
            <div className="chart-title">月度趋势</div>
            <div className="bar-chart">
              {(chatStats.monthly || []).map((val, i) => {
                const max = Math.max(1, ...(chatStats.monthly || [1]));
                return (
                  <div key={i} className="bar-col">
                    <div className="bar-fill" style={{ height: `${Math.max(3, (val / max) * 100)}%` }} />
                    <span className="bar-lbl">{i + 1}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 全屏图片灯箱（支持缩放与左右滑动） */}
      {lightboxIdx >= 0 && imageIds[lightboxIdx] && (
        <div className="lightbox-mask">
          <div className="lightbox-top">
            <span>{lightboxIdx + 1} / {imageIds.length}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="icon-btn"
                style={{ color: '#fff' }}
                onClick={() => window.open(apiUrl(`/api/media/img/${imageIds[lightboxIdx]}`), '_blank')}
                title="保存原图"
              >
                <Download size={20} />
              </button>
              <button
                className="icon-btn"
                style={{ color: '#fff' }}
                onClick={() => setLightboxIdx(-1)}
              >
                <X size={22} />
              </button>
            </div>
          </div>
          <div
            className="lightbox-stage"
            onTouchStart={onLightboxTouchStart}
            onTouchEnd={onLightboxTouchEnd}
            onClick={() => setZoomScale((s) => (s > 1 ? 1 : 2))}
          >
            <img
              src={apiUrl(`/api/media/img/${imageIds[lightboxIdx]}`)}
              alt=""
              style={{ transform: `scale(${zoomScale})` }}
            />
            {lightboxIdx > 0 && (
              <button
                className="lightbox-nav"
                style={{ left: 8 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((i) => i - 1);
                  setZoomScale(1);
                }}
              >
                ‹
              </button>
            )}
            {lightboxIdx < imageIds.length - 1 && (
              <button
                className="lightbox-nav"
                style={{ right: 8 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((i) => i + 1);
                  setZoomScale(1);
                }}
              >
                ›
              </button>
            )}
          </div>
        </div>
      )}

      {/* 全屏视频播放 */}
      {videoId > 0 && (
        <div className="lightbox-mask">
          <div className="lightbox-top">
            <span>视频播放</span>
            <button className="icon-btn" style={{ color: '#fff' }} onClick={() => setVideoId(0)}>
              <X size={22} />
            </button>
          </div>
          <div className="lightbox-stage">
            <video
              src={apiUrl(`/api/media/video/${videoId}`)}
              controls
              autoPlay
              playsInline
              style={{ maxWidth: '100%', maxHeight: '100%' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
