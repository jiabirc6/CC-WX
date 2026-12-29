import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, MessageCircle, Search, X } from 'lucide-react';
import { api } from '../api';
import Avatar from './Avatar';

const KINDS = [
  { key: 'friend', label: '好友' },
  { key: 'chatroom', label: '群聊' },
  { key: 'official', label: '公众号' },
  { key: '', label: '全部' },
];

export default function ContactsTab({ onOpenChatByWxid }) {
  const [contacts, setContacts] = useState([]);
  const [counts, setCounts] = useState({ all: 0, friend: 0, chatroom: 0, official: 0 });
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('friend');
  const [selected, setSelected] = useState(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.contacts(q.trim(), kind);
        if (!alive) return;
        if (Array.isArray(res)) {
          setContacts(res);
        } else {
          setContacts(Array.isArray(res?.rows) ? res.rows : []);
          if (res?.counts) setCounts(res.counts);
        }
      } catch {
        if (alive) setContacts([]);
      } finally {
        if (alive) setLoading(false);
      }
    }, q ? 180 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [q, kind]);

  // 按 A-Z / # 分组（仿手机微信通讯录）
  const { sections, letters } = useMemo(() => {
    const map = new Map();
    for (const c of contacts) {
      const lt = c.letter || '#';
      if (!map.has(lt)) map.set(lt, []);
      map.get(lt).push(c);
    }
    const keys = Array.from(map.keys()).sort((a, b) => {
      if (a === '#') return 1;
      if (b === '#') return -1;
      return a.localeCompare(b);
    });
    return {
      sections: keys.map((k) => ({ letter: k, items: map.get(k) })),
      letters: keys,
    };
  }, [contacts]);

  const jumpToLetter = (lt) => {
    const el = bodyRef.current?.querySelector(`[data-letter="${lt}"]`);
    if (el) el.scrollIntoView({ behavior: 'auto', block: 'start' });
  };

  const pillCount = (key) => {
    const n = key === '' ? counts.all : counts[key];
    return n > 0 ? ` (${n})` : '';
  };

  return (
    <>
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left">
            <span className="wx-header-title">通讯录</span>
            {counts.friend > 0 && <span className="wx-header-sub">({counts.friend} 位好友)</span>}
          </div>
        </div>
        <div className="wx-search-wrap" style={{ paddingTop: 0 }}>
          <div className="wx-search-box">
            <Search size={16} color="#999" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索备注、昵称、拼音或微信号"
            />
            {q && (
              <button className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => setQ('')}>
                <X size={15} />
              </button>
            )}
          </div>
        </div>
        <div className="pill-row">
          {KINDS.map((k) => (
            <button
              key={k.key}
              className={`pill ${kind === k.key ? 'active' : ''}`}
              onClick={() => setKind(k.key)}
            >
              {k.label}
              {pillCount(k.key)}
            </button>
          ))}
        </div>
      </header>

      <div className="wx-body" ref={bodyRef} style={{ position: 'relative' }}>
        {loading && contacts.length === 0 ? (
          <div className="empty-state">正在加载通讯录...</div>
        ) : contacts.length === 0 ? (
          <div className="empty-state">没有匹配的联系人</div>
        ) : (
          <>
            {sections.map((sec) => (
              <div key={sec.letter} data-letter={sec.letter}>
                <div className="contact-section-hdr">{sec.letter}</div>
                <div style={{ padding: '0 12px' }}>
                  <div className="chat-list">
                    {sec.items.map((c) => {
                      const displayName = c.remark || c.nickname || c.display || c.alias || c.wxid;
                      const showNickSub = Boolean(c.remark && c.nickname && c.remark !== c.nickname);
                      const isGroup = c.kind === 'chatroom' || (c.wxid || '').endsWith('@chatroom');
                      return (
                        <div
                          key={c.wxid}
                          className="chat-item"
                          style={{ paddingRight: 30 }}
                          onClick={() => setSelected(c)}
                        >
                          <Avatar wxid={c.wxid} name={displayName} size="sm" isGroup={isGroup} />
                          <div className="chat-item-main">
                            <div className="chat-item-name" style={{ fontSize: 15 }}>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{displayName}</span>
                              {c.is_wecom && <span className="wecom-tag">企微</span>}
                            </div>
                            {showNickSub && (
                              <div className="chat-item-preview" style={{ fontSize: 12 }}>
                                昵称：{c.nickname}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
            <div style={{ textAlign: 'center', padding: '16px 0 24px', fontSize: 13, color: 'var(--wx-text-2)' }}>
              共 {contacts.length} 位联系人
            </div>
          </>
        )}

        {/* 右侧微信 A-Z 快速索引条 */}
        {!q && letters.length > 3 && (
          <div className="alpha-index">
            {letters.map((lt) => (
              <button key={lt} className="alpha-btn" onClick={() => jumpToLetter(lt)}>
                {lt}
              </button>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div className="modal-page">
          <header className="wx-header">
            <div className="wx-header-inner">
              <div className="wx-header-left">
                <button className="icon-btn" onClick={() => setSelected(null)}>
                  <ChevronLeft size={24} />
                </button>
                <span className="wx-header-title">详细资料</span>
              </div>
            </div>
          </header>
          <div className="wx-body">
            {(() => {
              const title = selected.remark || selected.nickname || selected.display || selected.wxid;
              return (
                <>
                  <div
                    style={{
                      background: 'var(--wx-surface)',
                      padding: '20px 16px',
                      display: 'flex',
                      gap: 14,
                      alignItems: 'center',
                    }}
                  >
                    <Avatar wxid={selected.wxid} name={title} size="lg" isGroup={selected.kind === 'chatroom'} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 20, fontWeight: 600 }}>
                        {title}
                        {selected.is_wecom && <span className="wecom-tag" style={{ marginLeft: 6 }}>@企业微信</span>}
                      </div>
                      {selected.remark && selected.nickname && selected.remark !== selected.nickname && (
                        <div style={{ fontSize: 13, color: 'var(--wx-text-2)', marginTop: 4 }}>
                          昵称：{selected.nickname}
                        </div>
                      )}
                      <div style={{ fontSize: 12.5, color: 'var(--wx-text-2)', marginTop: 4, wordBreak: 'break-all' }}>
                        微信号：{selected.alias || selected.wxid}
                      </div>
                      {selected.msg_count > 0 && (
                        <div style={{ fontSize: 12.5, color: 'var(--wx-green)', marginTop: 4 }}>
                          已有 {selected.msg_count.toLocaleString()} 条聊天记录
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ padding: '18px 16px' }}>
                    <button
                      className="wx-btn primary"
                      onClick={() => {
                        const target = selected;
                        setSelected(null);
                        onOpenChatByWxid(target.wxid, title);
                      }}
                    >
                      <MessageCircle size={18} />
                      查看聊天记录
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </>
  );
}
