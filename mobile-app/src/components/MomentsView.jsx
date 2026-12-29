import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ExternalLink,
  Heart,
  Link2,
  MapPin,
  MessageSquare,
  Play,
  Search,
  X,
} from 'lucide-react';
import { api, momentMediaUrl } from '../api';
import { fmtFullTime } from '../utils';
import Avatar from './Avatar';

export default function MomentsView({ onBack, onToast }) {
  const [onlyMe, setOnlyMe] = useState(false);
  const [q, setQ] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [allTotal, setAllTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [dbFound, setDbFound] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [lightbox, setLightbox] = useState(null); // { urls: [], idx: 0 }

  const loadMoments = useCallback(
    async (offset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await api.moments({
          limit: 25,
          offset,
          q,
          onlyMe: onlyMe ? 1 : 0,
        });
        setDbFound(res.db_found !== false);
        setTotal(res.total || 0);
        setAllTotal(res.all_total || 0);
        setHasMore(Boolean(res.has_more));
        setItems((prev) => (append ? [...prev, ...(res.items || [])] : res.items || []));
      } catch (e) {
        onToast?.(`加载朋友圈失败：${e.message}`);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [q, onlyMe, onToast]
  );

  useEffect(() => {
    loadMoments(0, false);
  }, [loadMoments]);

  const submitSearch = (e) => {
    e.preventDefault();
    setQ(searchInput.trim());
  };

  return (
    <div className="modal-page">
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left center-align">
            <button className="icon-btn" onClick={onBack}>
              <ChevronLeft size={21} />
            </button>
            <span className="wx-header-title compact">朋友圈相册</span>
            {allTotal > 0 && <span className="wx-header-sub">({total})</span>}
          </div>
        </div>
      </header>

      <div className="wx-body" style={{ paddingBottom: 40 }}>
        {/* 筛选 + 搜索栏 */}
        <div style={{ padding: '10px 14px 4px' }}>
          <div className="seg-control" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 10 }}>
            <button
              className={`seg-btn ${!onlyMe ? 'active' : ''}`}
              onClick={() => setOnlyMe(false)}
            >
              全部动态 ({allTotal})
            </button>
            <button
              className={`seg-btn ${onlyMe ? 'active' : ''}`}
              onClick={() => setOnlyMe(true)}
            >
              只看我的
            </button>
          </div>

          <form onSubmit={submitSearch} className="wx-search-box" style={{ width: '100%' }}>
            <Search size={15} color="var(--ink-3)" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="搜索朋友圈文案、好友、地点或链接..."
            />
            {(searchInput || q) && (
              <button
                type="button"
                className="icon-btn"
                style={{ width: 26, height: 26 }}
                onClick={() => {
                  setSearchInput('');
                  setQ('');
                }}
              >
                <X size={14} />
              </button>
            )}
          </form>
        </div>

        {loading && <div className="empty-state">正在读取朋友圈归档...</div>}

        {!loading && !dbFound && (
          <div className="empty-state">
            <Camera size={34} style={{ opacity: 0.4, marginBottom: 10 }} />
            <div>NAS 暂未检测到已解密的 sns.db 朋友圈数据库</div>
          </div>
        )}

        {!loading && dbFound && items.length === 0 && (
          <div className="empty-state">未找到匹配的朋友圈记录</div>
        )}

        {!loading && items.length > 0 && (
          <div className="moments-list">
            {items.map((post) => {
              const medias = post.media || [];
              const gridCls =
                medias.length === 1
                  ? 'single'
                  : medias.length === 4
                    ? 'quad'
                    : 'multi';
              return (
                <article key={post.tid} className="moment-card">
                  <div className="moment-head">
                    <Avatar wxid={post.wxid} name={post.author} />
                    <div className="moment-meta">
                      <div className="moment-author">
                        <span>{post.author}</span>
                        {post.is_me && <span className="moment-me-tag">我</span>}
                      </div>
                      <div className="moment-time tnum">{fmtFullTime(post.create_time)}</div>
                    </div>
                  </div>

                  {post.text && <div className="moment-text">{post.text}</div>}

                  {/* 分享链接 / 音乐卡片 */}
                  {post.link_url && (
                    <div
                      className="moment-link"
                      onClick={() => window.open(post.link_url, '_blank')}
                    >
                      <span className="moment-link-icon"><Link2 size={16} /></span>
                      <span className="moment-link-title">{post.link_title || post.link_url}</span>
                      <ExternalLink size={13} color="var(--ink-3)" />
                    </div>
                  )}

                  {/* 九宫格加密图实时解密展示 */}
                  {medias.length > 0 && !post.link_url && (
                    <div className={`moment-grid ${gridCls}`}>
                      {medias.map((m, idx) => (
                        <div
                          key={idx}
                          className="moment-photo-wrap"
                          onClick={() => {
                            if (m.kind === 'video') {
                              window.open(momentMediaUrl(m, true), '_blank');
                            } else {
                              setLightbox({
                                urls: medias
                                  .filter((x) => x.kind !== 'video')
                                  .map((x) => momentMediaUrl(x, true)),
                                idx: Math.min(idx, medias.length - 1),
                              });
                            }
                          }}
                        >
                          <img
                            src={momentMediaUrl(m, false)}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              e.currentTarget.style.opacity = '0.25';
                            }}
                          />
                          {m.kind === 'video' && (
                            <span className="moment-video-play">
                              <Play size={20} fill="#fff" color="#fff" />
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {post.location && (
                    <div className="moment-loc">
                      <MapPin size={12} />
                      <span>{post.location}</span>
                    </div>
                  )}

                  {((post.likes && post.likes.length > 0) ||
                    (post.comments && post.comments.length > 0)) && (
                    <div className="moment-social">
                      {post.likes && post.likes.length > 0 && (
                        <div className="moment-likes">
                          <Heart size={12} color="#EF4444" fill="#EF4444" />
                          <span>{post.likes.join('、')}</span>
                        </div>
                      )}
                      {post.comments && post.comments.length > 0 && (
                        <div className="moment-comments">
                          {post.comments.map((cm, ci) => (
                            <div key={ci} className="moment-comment-row">
                              <MessageSquare size={11} style={{ marginRight: 5, opacity: 0.6 }} />
                              <strong>{cm.from}</strong>
                              {cm.to ? <> 回复 <strong>{cm.to}</strong></> : null}
                              ：{cm.content}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}

            {hasMore && (
              <button
                className="wx-btn secondary"
                style={{ margin: '10px 0 18px' }}
                disabled={loadingMore}
                onClick={() => loadMoments(items.length, true)}
              >
                {loadingMore ? '加载中...' : `加载更多（已显示 ${items.length}/${total}）`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* 朋友圈高清原图灯箱 */}
      {lightbox && (
        <div className="lightbox" onClick={() => setLightbox(null)}>
          <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <span>
              {lightbox.idx + 1} / {lightbox.urls.length}
            </span>
            <button className="icon-btn" style={{ color: '#fff' }} onClick={() => setLightbox(null)}>
              <X size={22} />
            </button>
          </div>
          <div className="lightbox-stage" onClick={(e) => e.stopPropagation()}>
            <img src={lightbox.urls[lightbox.idx]} alt="" />
          </div>
          {lightbox.urls.length > 1 && (
            <div className="lightbox-nav" onClick={(e) => e.stopPropagation()}>
              <button
                className="wx-btn secondary"
                style={{ width: 92 }}
                disabled={lightbox.idx <= 0}
                onClick={() => setLightbox((lb) => ({ ...lb, idx: Math.max(0, lb.idx - 1) }))}
              >
                上一张
              </button>
              <button
                className="wx-btn secondary"
                style={{ width: 92 }}
                disabled={lightbox.idx >= lightbox.urls.length - 1}
                onClick={() =>
                  setLightbox((lb) => ({
                    ...lb,
                    idx: Math.min(lb.urls.length - 1, lb.idx + 1),
                  }))
                }
              >
                下一张
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
