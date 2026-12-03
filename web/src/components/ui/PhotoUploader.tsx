"use client";

import React, { useRef, useState } from "react";
import { Image as ImageIcon, Trash2, Upload } from "lucide-react";

export function PhotoUploader({
  value,
  onChange,
  folder = "products",
  label = "Product Photo",
}: {
  value: string;
  onChange: (url: string) => void;
  folder?: string;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function handleFile(file: File) {
    setError("");
    setStatus("");
    if (file.size > 5 * 1024 * 1024) {
      setError("File exceeds 5 MB limit");
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("folder", folder);

      const res = await fetch("/api/uploads", {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.message || "Upload failed");
      }
      onChange(json.url);
      setStatus(`[STORED VIA ${String(json.storage || "s3").toUpperCase()}]`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="label-tech">{label}</span>
        {status && (
          <span className="text-[10px] font-mono text-[var(--success)]">{status}</span>
        )}
      </div>

      <div className="flex items-center gap-3 p-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)]">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={value}
            alt="Uploaded preview"
            className="w-14 h-14 rounded-[8px] object-cover border border-[var(--border-visible)] shrink-0"
          />
        ) : (
          <div className="w-14 h-14 rounded-[8px] border border-[var(--border-visible)] dot-grid flex items-center justify-center text-[var(--text-disabled)] shrink-0">
            <ImageIcon className="w-5 h-5" />
          </div>
        )}

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="nd-btn-secondary h-9 px-3 text-[11px] min-h-[36px]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? "Uploading..." : value ? "Replace Photo" : "Upload Photo"}</span>
            </button>
            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setStatus("");
                }}
                aria-label="Remove photo"
                className="h-9 px-2.5 rounded-full border border-[var(--border-visible)] text-[var(--accent)] hover:bg-[var(--accent-subtle)]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="text-[10px] font-mono text-[var(--text-secondary)] truncate">
            {value || "JPEG, PNG, WebP or GIF up to 5 MB (S3 Object Storage)"}
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = "";
          }}
        />
      </div>

      {error && (
        <div className="text-[11px] font-mono text-[var(--accent)]">[ERROR: {error}]</div>
      )}
    </div>
  );
}
