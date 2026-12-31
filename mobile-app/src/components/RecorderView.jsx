import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckSquare,
  ChevronLeft,
  Clock,
  Copy,
  Edit3,
  FileAudio,
  FileText,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api, apiUrl } from '../api';
import {
  cancelRecording,
  getRecorderStatus,
  isNativeRecorderAvailable,
  pauseRecording,
  resumeRecording,
  startRecording,
  stopRecording,
  uploadCapturedRecording,
} from '../audioRecorder';
import { copyText, fmtBytes, fmtFullTime } from '../utils';

const CATEGORIES = [
  { key: 'meeting', label: '会议纪要' },
  { key: 'talk', label: '谈话复盘' },
  { key: 'memo', label: '语音速记' },
];

const CATEGORY_LABEL = {
  meeting: '会议纪要',
  talk: '谈话复盘',
  memo: '语音速记',
};

function fmtClock(ms) {
  const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function fmtSecBrief(sec) {
  const n = Math.max(0, Math.round(sec || 0));
  if (n < 60) return `${n}秒`;
  const m = Math.floor(n / 60);
  const s = n % 60;
  return s ? `${m}分${s}秒` : `${m}分钟`;
}

export default function RecorderView({ asrCfg, aiCfg, onBack, onOpenAiConfig, onToast }) {
  const [recState, setRecState] = useState('idle'); // idle | recording | paused
  const [durationMs, setDurationMs] = useState(0);
  const [bars, setBars] = useState(() => new Array(18).fill(14));

  const [titleDraft, setTitleDraft] = useState('');
  const [category, setCategory] = useState('meeting');
  const [lang, setLang] = useState(asrCfg?.lang || 'zh');
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const [busyStage, setBusyStage] = useState('');

  // 历史记录列表
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loadingList, setLoadingList] = useState(false);
  const [filterQ, setFilterQ] = useState('');
  const [filterCat, setFilterCat] = useState('');

  // 详情视图
  const [selected, setSelected] = useState(null);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [detailTitleDraft, setDetailTitleDraft] = useState('');

  const fileInputRef = useRef(null);
  const nativeCapable = isNativeRecorderAvailable();

  const availableLangs = (asrCfg?.available_langs || []).filter((x) => x.available);

  const loadList = useCallback(async (q = filterQ, cat = filterCat) => {
    setLoadingList(true);
    try {
      const res = await api.recorderList({ q: q.trim(), category: cat, limit: 80 });
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (e) {
      onToast(`加载录音列表失败：${e.message}`);
    } finally {
      setLoadingList(false);
    }
  }, [filterQ, filterCat, onToast]);

  // 挂载时恢复可能正在后台进行的原生录音 + 加载历史列表
  useEffect(() => {
    getRecorderStatus()
      .then((st) => {
        if (st?.state === 'recording' || st?.state === 'paused') {
          setRecState(st.state);
          setDurationMs(st.durationMs || 0);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadList(filterQ, filterCat);
    }, 180);
    return () => clearTimeout(t);
  }, [filterQ, filterCat, loadList]);

  // 录音计时与波形轮询（从原生服务拉真实状态，息屏切回瞬间同步）
  useEffect(() => {
    if (recState !== 'recording' && recState !== 'paused') return undefined;
    const timer = setInterval(async () => {
      try {
        const st = await getRecorderStatus();
        if (st) {
          setDurationMs(st.durationMs || 0);
          if (st.state !== recState) {
            setRecState(st.state || 'idle');
          }
          if (st.state === 'recording') {
            const amp = Math.max(12, Math.min(100, (st.amplitude || 0) + 12));
            setBars((prev) => [...prev.slice(1), amp]);
          }
        }
      } catch {
        // ignore
      }
    }, 220);
    return () => clearInterval(timer);
  }, [recState]);

  const handleStart = async () => {
    if (busyStage) return;
    try {
      await startRecording();
      setDurationMs(0);
      setBars(new Array(18).fill(14));
      setRecState('recording');
      onToast(nativeCapable ? '已开始录音（息屏/切后台不中断）' : '已开始录音');
    } catch (e) {
      onToast(e.message || '启动录音失败');
    }
  };

  const handlePauseResume = async () => {
    try {
      if (recState === 'recording') {
        const st = await pauseRecording();
        setRecState(st?.state || 'paused');
        setDurationMs(st?.durationMs || durationMs);
      } else if (recState === 'paused') {
        const st = await resumeRecording();
        setRecState(st?.state || 'recording');
      }
    } catch (e) {
      onToast(e.message || '操作失败');
    }
  };

  const handleCancel = async () => {
    try {
      await cancelRecording();
      setRecState('idle');
      setDurationMs(0);
      setBars(new Array(18).fill(14));
      onToast('已取消本次录音');
    } catch (e) {
      onToast(e.message || '取消失败');
    }
  };

  const handleStopAndProcess = async () => {
    if (busyStage) return;
    setBusyStage('正在封装音频...');
    try {
      const captured = await stopRecording();
      setRecState('idle');
      setDurationMs(0);
      setBars(new Array(18).fill(14));

      setBusyStage(autoAnalyze ? '正在上传 → TinyASR 识别 → AI 生成纪要...' : '正在上传 → TinyASR 本地识别...');
      const res = await uploadCapturedRecording(captured, {
        title: titleDraft.trim(),
        category,
        lang,
        autoAnalyze: autoAnalyze ? 1 : 0,
      });
      setTitleDraft('');
      if (res?.recording) {
        setSelected(res.recording);
        setTranscriptDraft(res.recording.transcript || '');
        setDetailTitleDraft(res.recording.title || '');
        loadList();
        if (res.ai_notice) {
          onToast(`已转写完成（${res.ai_notice}）`);
        } else {
          onToast(`转写分析完成（识别耗时 ${((res.recording.elapsed_ms || 0) / 1000).toFixed(1)}s）`);
        }
      }
    } catch (e) {
      onToast(`处理失败：${e.message}`);
    } finally {
      setBusyStage('');
    }
  };

  const handleImportFile = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file || busyStage) return;
    setBusyStage(autoAnalyze ? `正在上传「${file.name}」→ 识别并分析...` : `正在上传「${file.name}」→ 本地识别...`);
    try {
      const baseTitle = titleDraft.trim() || file.name.replace(/\.[^.]+$/, '');
      const res = await api.recorderUploadFile(file, {
        title: baseTitle,
        category,
        lang,
        autoAnalyze: autoAnalyze ? 1 : 0,
      });
      setTitleDraft('');
      if (res?.recording) {
        setSelected(res.recording);
        setTranscriptDraft(res.recording.transcript || '');
        setDetailTitleDraft(res.recording.title || '');
        loadList();
        onToast(res.ai_notice ? `已导入转写（${res.ai_notice}）` : '导入并分析完成');
      }
    } catch (e) {
      onToast(`导入失败：${e.message}`);
    } finally {
      setBusyStage('');
    }
  };

  const openDetail = async (item) => {
    setSelected(item);
    setEditingTranscript(false);
    setEditingTitle(false);
    setTranscriptDraft(item.transcript || '');
    setDetailTitleDraft(item.title || '');
    try {
      const res = await api.recorderDetail(item.id);
      if (res?.recording) {
        setSelected(res.recording);
        setTranscriptDraft(res.recording.transcript || '');
        setDetailTitleDraft(res.recording.title || '');
      }
    } catch {
      // keep list snapshot
    }
  };

  const handleToggleTodo = async (todoId) => {
    if (!selected) return;
    const todos = (selected.analysis?.todos || []).map((t) =>
      t.id === todoId ? { ...t, done: !t.done } : t
    );
    const optimistic = { ...selected, analysis: { ...(selected.analysis || {}), todos } };
    setSelected(optimistic);
    try {
      const res = await api.recorderUpdate(selected.id, { todos });
      if (res?.recording) {
        setSelected(res.recording);
        setItems((prev) => prev.map((x) => (x.id === selected.id ? res.recording : x)));
      }
    } catch (e) {
      onToast(`更新待办失败：${e.message}`);
    }
  };

  const handleSaveTitle = async () => {
    if (!selected || !detailTitleDraft.trim()) return;
    try {
      const res = await api.recorderUpdate(selected.id, { title: detailTitleDraft.trim() });
      if (res?.recording) {
        setSelected(res.recording);
        setItems((prev) => prev.map((x) => (x.id === selected.id ? res.recording : x)));
        setEditingTitle(false);
        onToast('标题已更新');
      }
    } catch (e) {
      onToast(`保存失败：${e.message}`);
    }
  };

  const handleSaveTranscript = async () => {
    if (!selected) return;
    try {
      const res = await api.recorderUpdate(selected.id, { transcript: transcriptDraft });
      if (res?.recording) {
        setSelected(res.recording);
        setItems((prev) => prev.map((x) => (x.id === selected.id ? res.recording : x)));
        setEditingTranscript(false);
        onToast('逐字稿已保存');
      }
    } catch (e) {
      onToast(`保存失败：${e.message}`);
    }
  };

  const handleReanalyze = async (newCat = selected?.category || 'meeting', retranscribe = false) => {
    if (!selected || reanalyzing) return;
    setReanalyzing(true);
    try {
      const res = await api.recorderAnalyze(selected.id, {
        category: newCat,
        retranscribe,
        lang,
      });
      if (res?.recording) {
        setSelected(res.recording);
        setTranscriptDraft(res.recording.transcript || '');
        setItems((prev) => prev.map((x) => (x.id === selected.id ? res.recording : x)));
        onToast(res.ai_notice ? res.ai_notice : '已重新生成结构化纪要');
      }
    } catch (e) {
      onToast(`分析失败：${e.message}`);
    } finally {
      setReanalyzing(false);
    }
  };

  const handleExportObsidian = async () => {
    if (!selected) return;
    try {
      const res = await api.recorderExportObsidian(selected.id, 1);
      const ok = await copyText(res.markdown || '');
      onToast(ok ? `已复制 Obsidian Markdown（${res.filename}）` : '复制失败');
    } catch (e) {
      onToast(`导出失败：${e.message}`);
    }
  };

  const handleDelete = async (recId) => {
    if (!window.confirm('确认删除这条录音及分析纪要？删除后不可恢复。')) return;
    try {
      await api.recorderDelete(recId);
      setItems((prev) => prev.filter((x) => x.id !== recId));
      setTotal((t) => Math.max(0, t - 1));
      if (selected?.id === recId) setSelected(null);
      onToast('已删除录音记录');
    } catch (e) {
      onToast(`删除失败：${e.message}`);
    }
  };

  // ==================== 详情视图 ====================
  if (selected) {
    const a = selected.analysis || {};
    const hasAnalysis = Boolean(
      a.summary ||
        (a.key_points && a.key_points.length) ||
        (a.decisions && a.decisions.length) ||
        (a.todos && a.todos.length)
    );
    return (
      <div className="modal-page">
        <header className="wx-header">
          <div className="wx-header-inner">
            <div className="wx-header-left center-align">
              <button className="icon-btn" onClick={() => setSelected(null)}>
                <ChevronLeft size={21} />
              </button>
              <span className="wx-header-title compact">录音纪要详情</span>
            </div>
            <div className="wx-header-right">
              <button className="icon-btn" title="复制 Obsidian Markdown" onClick={handleExportObsidian}>
                <FileText size={18} />
              </button>
              <button className="icon-btn" title="删除" onClick={() => handleDelete(selected.id)}>
                <Trash2 size={18} color="var(--danger)" />
              </button>
            </div>
          </div>
        </header>

        <div className="wx-body" style={{ padding: '12px 14px 40px' }}>
          {/* 标题与元信息卡片 */}
          <div className="ai-card">
            {editingTitle ? (
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <input
                  className="ai-input"
                  value={detailTitleDraft}
                  onChange={(e) => setDetailTitleDraft(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button className="wx-btn primary" style={{ width: 64, height: 38 }} onClick={handleSaveTitle}>
                  保存
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.4 }}>{selected.title}</div>
                <button
                  className="icon-btn"
                  style={{ width: 30, height: 30, flexShrink: 0 }}
                  onClick={() => {
                    setDetailTitleDraft(selected.title || '');
                    setEditingTitle(true);
                  }}
                >
                  <Edit3 size={14} />
                </button>
              </div>
            )}

            <div className="rec-meta-row">
              <span className="rec-badge">{CATEGORY_LABEL[selected.category] || '会议纪要'}</span>
              <span>{fmtFullTime(selected.created_at)}</span>
              <span>· {fmtSecBrief(selected.duration_sec)}</span>
              {selected.elapsed_ms > 0 && <span>· TinyASR {(selected.elapsed_ms / 1000).toFixed(1)}s</span>}
            </div>

            <audio
              controls
              preload="metadata"
              src={apiUrl(`/api/recorder/${encodeURIComponent(selected.id)}/audio`)}
              style={{ width: '100%', height: 38, marginTop: 10 }}
            />
          </div>

          {/* AI 结构化纪要卡片 */}
          <div className="ai-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 650, fontSize: 14.5 }}>
                <Sparkles size={16} color="var(--accent)" />
                AI 结构化纪要
              </div>
              <button
                className="wx-btn secondary"
                style={{ width: 'auto', height: 30, padding: '0 10px', fontSize: 12 }}
                disabled={reanalyzing}
                onClick={() => handleReanalyze(selected.category, false)}
              >
                <RefreshCw size={12} className={reanalyzing ? 'spin' : ''} />
                {reanalyzing ? '分析中...' : hasAnalysis ? '重新分析' : '生成纪要'}
              </button>
            </div>

            {/* 切换分析模式 */}
            <div className="seg-control" style={{ marginBottom: 12 }}>
              {CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`seg-btn ${selected.category === c.key ? 'active' : ''}`}
                  disabled={reanalyzing}
                  onClick={() => handleReanalyze(c.key, false)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {!hasAnalysis ? (
              <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                {selected.error || '尚未生成 AI 结构化纪要。'}
                {!aiCfg?.configured && (
                  <div style={{ marginTop: 8 }}>
                    <button
                      className="wx-btn primary"
                      style={{ height: 36, fontSize: 13 }}
                      onClick={() => onOpenAiConfig?.()}
                    >
                      去配置 AI 模型
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="rec-analysis-body">
                {a.summary && (
                  <div className="rec-sec">
                    <div className="rec-sec-title">核心摘要</div>
                    <div className="rec-summary-box">{a.summary}</div>
                  </div>
                )}

                {Array.isArray(a.key_points) && a.key_points.length > 0 && (
                  <div className="rec-sec">
                    <div className="rec-sec-title">关键要点</div>
                    <ul className="rec-bullet-list">
                      {a.key_points.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(a.decisions) && a.decisions.length > 0 && (
                  <div className="rec-sec">
                    <div className="rec-sec-title">关键结论</div>
                    <ul className="rec-bullet-list">
                      {a.decisions.map((dc, i) => (
                        <li key={i}>{dc}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(a.todos) && a.todos.length > 0 && (
                  <div className="rec-sec">
                    <div className="rec-sec-title">
                      <CheckSquare size={14} /> 行动项 To-Do（{a.todos.filter((t) => t.done).length}/{a.todos.length}）
                    </div>
                    <div className="rec-todo-list">
                      {a.todos.map((td) => (
                        <div
                          key={td.id}
                          className={`rec-todo-item ${td.done ? 'done' : ''}`}
                          onClick={() => handleToggleTodo(td.id)}
                        >
                          <span className={`rec-todo-check ${td.done ? 'checked' : ''}`}>
                            {td.done && <Check size={12} strokeWidth={3} />}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="rec-todo-text">{td.text}</div>
                            {(td.owner || td.due) && (
                              <div className="rec-todo-sub">
                                {td.owner && <span>负责人：{td.owner}</span>}
                                {td.due && <span>时间：{td.due}</span>}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {((a.people && a.people.length > 0) ||
                  (a.dates && a.dates.length > 0) ||
                  (a.tags && a.tags.length > 0)) && (
                  <div className="rec-sec">
                    <div className="rec-sec-title">提取的人物 · 时间 · 标签</div>
                    <div className="rec-chips">
                      {(a.people || []).map((p, i) => (
                        <span key={`p-${i}`} className="rec-chip tone-person">
                          <Users size={11} /> {p}
                        </span>
                      ))}
                      {(a.dates || []).map((d, i) => (
                        <span key={`d-${i}`} className="rec-chip tone-date">
                          <Calendar size={11} /> {d}
                        </span>
                      ))}
                      {(a.tags || []).map((tg, i) => (
                        <span key={`t-${i}`} className="rec-chip">#{tg}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 完整逐字稿 */}
          <div className="ai-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontWeight: 650, fontSize: 14.5 }}>完整逐字稿</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="wx-btn secondary"
                  style={{ width: 'auto', height: 28, padding: '0 9px', fontSize: 12 }}
                  onClick={async () => {
                    const ok = await copyText(selected.transcript || '');
                    onToast(ok ? '已复制逐字稿' : '复制失败');
                  }}
                >
                  <Copy size={12} /> 复制
                </button>
                <button
                  className="wx-btn secondary"
                  style={{ width: 'auto', height: 28, padding: '0 9px', fontSize: 12 }}
                  onClick={() => {
                    setTranscriptDraft(selected.transcript || '');
                    setEditingTranscript((v) => !v);
                  }}
                >
                  <Edit3 size={12} /> {editingTranscript ? '取消' : '纠错'}
                </button>
              </div>
            </div>

            {editingTranscript ? (
              <div>
                <textarea
                  className="ai-input"
                  rows={8}
                  style={{ width: '100%', lineHeight: 1.65, fontFamily: 'inherit', resize: 'vertical' }}
                  value={transcriptDraft}
                  onChange={(e) => setTranscriptDraft(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button className="wx-btn primary" style={{ height: 38 }} onClick={handleSaveTranscript}>
                    保存纠错文本
                  </button>
                  <button
                    className="wx-btn secondary"
                    style={{ height: 38 }}
                    onClick={async () => {
                      await handleSaveTranscript();
                      handleReanalyze(selected.category, false);
                    }}
                  >
                    保存并重析
                  </button>
                </div>
              </div>
            ) : (
              <div className="rec-transcript-box">{selected.transcript || '（无内容）'}</div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
              <button className="wx-btn secondary" style={{ height: 38, fontSize: 13 }} onClick={handleExportObsidian}>
                <FileText size={14} /> 导出 Obsidian
              </button>
              <button
                className="wx-btn secondary"
                style={{ height: 38, fontSize: 13 }}
                disabled={reanalyzing}
                onClick={() => handleReanalyze(selected.category, true)}
              >
                <RefreshCw size={14} className={reanalyzing ? 'spin' : ''} /> 重新识别音频
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 主采集与列表视图 ====================
  return (
    <div className="modal-page">
      <header className="wx-header">
        <div className="wx-header-inner">
          <div className="wx-header-left center-align">
            <button className="icon-btn" onClick={onBack}>
              <ChevronLeft size={21} />
            </button>
            <span className="wx-header-title compact">录音采集与纪要</span>
          </div>
          <div className="wx-header-right">
            <button
              className="icon-btn"
              title="导入手机本地音频文件"
              disabled={Boolean(busyStage) || recState !== 'idle'}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={18} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm,.aac,.flac"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
          </div>
        </div>
      </header>

      <div className="wx-body" style={{ padding: '12px 14px 40px' }}>
        {/* 录音采集控制台 */}
        <div className="ai-card rec-console">
          <div className="seg-control" style={{ marginBottom: 10 }}>
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                className={`seg-btn ${category === c.key ? 'active' : ''}`}
                disabled={recState !== 'idle' || Boolean(busyStage)}
                onClick={() => setCategory(c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <input
            className="ai-input"
            placeholder="可选标题（留空将由 AI 自动提炼标题）"
            value={titleDraft}
            disabled={Boolean(busyStage)}
            onChange={(e) => setTitleDraft(e.target.value)}
            style={{ marginBottom: 10 }}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--ink-2)' }}>语种</span>
              <select
                className="ai-input"
                style={{ width: 'auto', height: 30, padding: '0 8px', fontSize: 12 }}
                value={lang}
                disabled={recState !== 'idle' || Boolean(busyStage)}
                onChange={(e) => setLang(e.target.value)}
              >
                {(availableLangs.length > 0
                  ? availableLangs
                  : [{ code: 'zh', label: '普通话（简体）' }]
                ).map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--ink-2)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoAnalyze}
                onChange={(e) => setAutoAnalyze(e.target.checked)}
              />
              录完自动 AI 生成纪要
            </label>
          </div>

          {/* 计时器 + 动态声波条 */}
          <div className="rec-meter-box">
            <div className={`rec-timer ${recState === 'recording' ? 'live' : ''}`}>
              {fmtClock(durationMs)}
            </div>
            <div className="rec-bars" aria-hidden="true">
              {bars.map((h, i) => (
                <i
                  key={i}
                  style={{
                    height: `${Math.max(12, Math.min(100, recState === 'recording' ? h : 14))}%`,
                    opacity: recState === 'recording' ? 0.92 : 0.28,
                  }}
                />
              ))}
            </div>
            <div className="rec-hint">
              {busyStage ? (
                <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{busyStage}</span>
              ) : recState === 'recording' ? (
                nativeCapable
                  ? '● 正在录音 · 已开启后台保活，息屏或切其他 App 不中断'
                  : '● 正在录音中（网页模式请保持当前页打开）'
              ) : recState === 'paused' ? (
                '⏸ 录音已暂停，可点击继续或直接完成分析'
              ) : nativeCapable ? (
                '点击下方按钮开始采集 · 支持息屏后台录音 · 音频仅传私有 NAS'
              ) : (
                '点击开始录音，或点右上角导入已有音频文件'
              )}
            </div>
          </div>

          {/* 主控操作按钮 */}
          {busyStage ? (
            <button className="wx-btn primary" disabled style={{ height: 46 }}>
              <RefreshCw size={17} className="spin" /> 处理中，请稍候...
            </button>
          ) : recState === 'idle' ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
              <button className="rec-big-btn" onClick={handleStart} title="开始录音">
                <Mic size={26} />
              </button>
              <button
                className="wx-btn secondary"
                style={{ width: 'auto', height: 42, padding: '0 14px', fontSize: 13 }}
                onClick={() => fileInputRef.current?.click()}
              >
                <FileAudio size={15} /> 导入音频文件
              </button>
            </div>
          ) : (
            <div className="rec-controls-row">
              <button className="rec-sub-btn danger" onClick={handleCancel} title="放弃本次录音">
                <X size={20} />
                <span>取消</span>
              </button>
              <button className="rec-sub-btn" onClick={handlePauseResume} title={recState === 'recording' ? '暂停' : '继续'}>
                {recState === 'recording' ? <Pause size={20} /> : <Play size={20} />}
                <span>{recState === 'recording' ? '暂停' : '继续'}</span>
              </button>
              <button className="rec-stop-btn" onClick={handleStopAndProcess}>
                <Square size={17} fill="currentColor" />
                <span>完成并分析</span>
              </button>
            </div>
          )}
        </div>

        {/* 历史录音与检索 */}
        <div className="ai-section-label" style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between' }}>
          <span>历史录音档案 ({total})</span>
        </div>

        <div style={{ display: 'flex', gap: 8, margin: '8px 0 10px' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={14} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--ink-3)' }} />
            <input
              className="ai-input"
              style={{ paddingLeft: 32, height: 38 }}
              placeholder="搜索标题、逐字稿或纪要关键词..."
              value={filterQ}
              onChange={(e) => setFilterQ(e.target.value)}
            />
          </div>
          <select
            className="ai-input"
            style={{ width: 96, height: 38, padding: '0 8px', fontSize: 12.5 }}
            value={filterCat}
            onChange={(e) => setFilterCat(e.target.value)}
          >
            <option value="">全部分类</option>
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>
        </div>

        {loadingList && items.length === 0 ? (
          <div className="ai-card" style={{ textAlign: 'center', color: 'var(--ink-3)', padding: 24 }}>
            加载中...
          </div>
        ) : items.length === 0 ? (
          <div className="ai-card" style={{ textAlign: 'center', color: 'var(--ink-3)', padding: 28, fontSize: 13 }}>
            暂无录音档案，点击上方麦克风开始采集第一段声音吧
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {items.map((item) => {
              const a = item.analysis || {};
              const todos = a.todos || [];
              const doneCnt = todos.filter((t) => t.done).length;
              return (
                <div key={item.id} className="ai-card rec-list-card" onClick={() => openDetail(item)}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ fontWeight: 650, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.title || '未命名录音'}
                    </div>
                    <span className="rec-badge">{CATEGORY_LABEL[item.category] || '纪要'}</span>
                  </div>
                  <div className="rec-meta-row" style={{ marginTop: 4 }}>
                    <span><Clock size={11} style={{ verticalAlign: -1 }} /> {fmtSecBrief(item.duration_sec)}</span>
                    <span>· {fmtFullTime(item.created_at)}</span>
                    {item.file_size > 0 && <span>· {fmtBytes(item.file_size)}</span>}
                    {todos.length > 0 && (
                      <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                        · 待办 {doneCnt}/{todos.length}
                      </span>
                    )}
                  </div>
                  <div className="rec-list-preview">
                    {a.summary || item.transcript || '（无文本内容）'}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
