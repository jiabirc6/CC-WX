import React, { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { apiUrl, getAccessToken, getServerUrl, onServerChange } from '../api';
import { avatarColor, avatarLetter } from '../utils';

// 按完整 URL 缓存失败记录，避免内网切 CF 公网或更新口令后沿用旧失败状态
const failedUrls = new Set();

export default function Avatar({
  wxid,
  name,
  size = '', // '' | 'sm' | 'lg'
  isGroup = false,
  style,
}) {
  const key = wxid || '';
  const [serverSig, setServerSig] = useState(() => `${getServerUrl()}|${getAccessToken()}`);

  useEffect(() => {
    return onServerChange((cfg) => {
      setServerSig(`${cfg.activeUrl}|${cfg.accessToken}`);
    });
  }, []);

  const src = key ? apiUrl(`/api/app/avatar/${encodeURIComponent(key)}`) : '';
  const [failed, setFailed] = useState(() => !src || failedUrls.has(src));
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(!src || failedUrls.has(src));
    setLoaded(false);
  }, [src, serverSig]);

  return (
    <div
      className={`avatar ${size}`}
      style={{
        background: avatarColor(key || name || '?'),
        ...style,
      }}
    >
      {!loaded && <span>{avatarLetter(name || key)}</span>}
      {!failed && src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className={`avatar-img ${loaded ? 'ready' : ''}`}
          onLoad={() => setLoaded(true)}
          onError={() => {
            failedUrls.add(src);
            setFailed(true);
          }}
        />
      )}
      {isGroup && (
        <span className="avatar-group-badge">
          <Users size={size === 'sm' ? 9 : 10} />
        </span>
      )}
    </div>
  );
}
