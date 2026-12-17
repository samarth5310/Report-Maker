'use client';

import { useEffect, useState, type ChangeEvent } from 'react';
import { compressImageForUpload } from '@/lib/imageCompression';
import { ImageIcon, Loader2, RotateCcw, Upload } from 'lucide-react';

interface ImageUploadFieldProps {
  reportId: string;
  kind: 'university_logo' | 'college_logo' | 'figure';
  value: string;
  onChange: (nextPath: string) => void;
  defaultBundledPath?: string;
  label: string;
  helperText?: string;
}

function getBundledPublicUrl(val: string): string | null {
  if (!val.startsWith('bundled://')) return null;
  const rawName = val.slice('bundled://'.length);
  const name = rawName === 'bgmit-logo.jpg' ? 'bgmit-logo.png' : rawName;
  return `/defaults/${name}`;
}

export default function ImageUploadField({
  reportId,
  kind,
  value,
  onChange,
  defaultBundledPath,
  label,
  helperText,
}: ImageUploadFieldProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statsMsg, setStatsMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const bundled = value ? getBundledPublicUrl(value) : null;
    if (bundled) {
      setPreviewUrl(bundled);
      return;
    }

    if (!value || !value.startsWith('asset://')) {
      setPreviewUrl(null);
      return;
    }

    fetch(`/api/assets/signed-url?path=${encodeURIComponent(value)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.signedUrl) {
          setPreviewUrl(data.signedUrl);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [value]);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setStatsMsg(null);
    setUploading(true);

    try {
      const compressed = await compressImageForUpload(file);

      const formData = new FormData();
      formData.append('file', compressed.blob, compressed.filename);
      formData.append('reportId', reportId);
      formData.append('kind', kind);

      const resp = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      const body = await resp.json();
      if (!resp.ok) {
        throw new Error(body.message || 'Upload failed.');
      }

      if (body.signedUrl) {
        setPreviewUrl(body.signedUrl);
      }
      const origKb = Math.round(compressed.originalBytes / 1024);
      const nextKb = Math.round(compressed.compressedBytes / 1024);
      setStatsMsg(
        origKb > nextKb
          ? `Compressed ${origKb} KB → ${nextKb} KB (${body.mimeType})`
          : `Uploaded ${nextKb} KB (${body.mimeType})`
      );
      onChange(body.assetRef);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-800">{label}</p>
          {helperText && <p className="mt-0.5 text-xs text-slate-500">{helperText}</p>}
        </div>
        {defaultBundledPath && value !== defaultBundledPath && (
          <button
            type="button"
            onClick={() => {
              setStatsMsg(null);
              setError(null);
              onChange(defaultBundledPath);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3 w-3" />
            Use Default Logo
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-32 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt={label}
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <div className="flex flex-col items-center text-slate-400">
              <ImageIcon className="h-6 w-6" />
              <span className="mt-1 text-[11px]">No image</span>
            </div>
          )}
        </div>

        <div className="flex-1">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50">
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-700" />
            ) : (
              <Upload className="h-3.5 w-3.5 text-brand-700" />
            )}
            <span>{uploading ? 'Compressing & Uploading...' : 'Choose PNG / JPG'}</span>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
              onChange={handleFileSelect}
              disabled={uploading}
              className="hidden"
            />
          </label>
          <p className="mt-1.5 text-[11px] text-slate-500">
            PNG or JPG only • Auto-compressed before upload • Max 5 MB
          </p>
          {statsMsg && <p className="mt-1 text-xs font-medium text-emerald-700">{statsMsg}</p>}
          {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
        </div>
      </div>
    </div>
  );
}
