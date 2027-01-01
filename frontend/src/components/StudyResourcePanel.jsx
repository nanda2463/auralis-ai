import { Skeleton } from './ui/MotionDetails';
import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { UploadCloud, FileText, Trash2, CheckSquare } from 'lucide-react';

const StudyResourcePanel = ({ selectedIds, onSelectionChange }) => {
  const [resources, setResources] = useState([]);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');

  const [libraryState, setLibraryState] = useState('loading');
  const fetchResources = useCallback(async () => {
    try {
      const res = await axios.get('/api/study/resources');
      const items = res.data?.data?.resources;
      if (!Array.isArray(items)) throw new Error('Missing resource list');
      setResources(items);
      setLibraryState('ready');
    } catch {
      setLibraryState('failed');
    }
  }, []);

  useEffect(() => {
    fetchResources();
  }, [fetchResources]);

  const uploadFile = async (file) => {
    if (!file || uploading) return;
    if (file.size > 50 * 1024 * 1024) return setError('Choose a document up to 50 MB.');
    setProgress(0);
    const form = new FormData();
    form.append('file', file);
    setUploading(true);
    setError('');

    try {
      await axios.post('/api/study/resources/upload', form, {
        timeout: 300000,
        onUploadProgress: ({ loaded, total }) => {
          if (total) setProgress(Math.floor(100 * loaded / total));
        },
      });
      await fetchResources();
    } catch (err) {
      setError(err.response?.status === 413 ? 'Upload too large. Try a smaller file.'
        : err.response?.data?.message || 'Upload failed. Check your connection and retry.');
    }
    setUploading(false);
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    await uploadFile(file);
    e.target.value = '';
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    await uploadFile(file);
  };

  const toggleSelect = (id) => {
    const sid = String(id);
    if (selectedIds.includes(sid)) {
      onSelectionChange(selectedIds.filter((x) => x !== sid));
    } else {
      onSelectionChange([...selectedIds, sid]);
    }
  };

  const selectAll = () => {
    onSelectionChange(resources.map((r) => String(r.id)));
  };

  const clearSelection = () => onSelectionChange([]);

  const handleDelete = async (id) => {
    if (!confirm('Delete this resource?')) return;
    try {
      await axios.delete(`/api/study/resources/${id}`);
      onSelectionChange(selectedIds.filter((x) => x !== String(id)));
      fetchResources();
    } catch (err) {
      setError(err.response?.data?.message || 'Delete failed');
    }
  };

  return (
    <div className="glass-panel p-5 flex flex-col h-full border-white/[0.12]">
      <div className="mb-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-cyan-300" />
            <span>Study Resources</span>
          </h2>
          <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
            {resources.length} {resources.length === 1 ? 'file' : 'files'}
          </span>
        </div>
        <p className="text-slate-400 text-xs mt-1">
          PDF, PPT, PPTX, DOCX and TXT
        </p>
      </div>

      {/* Drag & Drop Upload Zone */}
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`focus-within:ring-2 focus-within:ring-current flex flex-col items-center justify-center text-center p-4 rounded-xl border border-dashed transition-all cursor-pointer mb-3.5 ${
          dragActive
            ? 'border-cyan-400 bg-cyan-500/15'
            : 'border-white/15 bg-white/[0.03] hover:bg-violet-500/10 hover:border-violet-400/40'
        }`}
      >
        <UploadCloud className="w-5 h-5 text-cyan-300 mb-1.5" />
        <span className="text-xs font-semibold text-white">
          {uploading ? (progress === 100 ? 'Indexing...' : 'Uploading ' + progress + '%') : 'Click or drop file here'}
        </span>
        <span className="text-[11px] text-slate-400 mt-0.5">Max 50 MB / 2 million extracted characters</span>
        <input
          type="file"
          accept=".pdf,.txt,.docx,.ppt,.pptx"
          className="sr-only"
          aria-label="Upload a study document"
          disabled={uploading}
          onChange={handleUpload}
        />
      </label>

      {error && (
        <p className="text-rose-300 text-xs mb-3 bg-rose-950/50 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
          {error}
        </p>
      )}

      {/* Selection Bar */}
      <div className="flex items-center justify-between gap-2 mb-3 text-xs whitespace-nowrap">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={selectAll}
            className="text-cyan-300 hover:text-cyan-200 font-medium"
          >
            Select all
          </button>
          <span className="text-slate-600">|</span>
          <button
            type="button"
            onClick={clearSelection}
            className="text-slate-400 hover:text-slate-200"
          >
            Clear
          </button>
        </div>
        <span className="text-slate-400 font-mono text-[11px]">
          {selectedIds.length} selected
        </span>
      </div>

      {/* Resource List */}
      {libraryState === 'failed' && (
        <div role="alert" className="text-sm py-3">
          Couldn’t refresh your files.{' '}
          <button type="button" className="underline" onClick={() => {
            setLibraryState('loading');
            fetchResources();
          }}>Try again</button>
        </div>
      )}
      {libraryState === 'loading' && <div role="status" className="py-3 space-y-3">
        <span className="sr-only">Loading files…</span>
        <Skeleton className="h-10" /><Skeleton className="h-10 w-4/5" />
      </div>}
      {resources.length === 0 && libraryState === 'ready' ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-2 rounded-xl bg-white/[0.02] border border-white/[0.06]">
          <CheckSquare className="w-5 h-5 text-slate-500 mb-2" />
          <p className="text-slate-400 text-xs leading-relaxed">
            No files yet. Upload lecture slides, PDFs, or notes to unlock document-aware Q&amp;A and quizzes.
          </p>
        </div>
      ) : (
        <ul className="flex-1 space-y-2 min-h-[84px] max-h-[380px] overflow-y-auto pr-1">
          {resources.map((r) => {
            const isSelected = selectedIds.includes(String(r.id));
            return (
              <li
                key={r.id}
                onClick={() => toggleSelect(r.id)}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                  isSelected
                    ? 'border-violet-400/50 bg-violet-500/15'
                    : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleSelect(r.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1 accent-violet-500"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {r.originalName}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {r.fileType.toUpperCase()} · {(r.textLength / 1000).toFixed(1)}k chars
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(r.id);
                  }}
                  className="p-1 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors shrink-0"
                  title="Delete resource"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default StudyResourcePanel;
