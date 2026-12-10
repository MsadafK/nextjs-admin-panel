'use client';

import { AlertCircle, RefreshCw } from 'lucide-react';

export default function UserLoadError({ error, onRetry }) {
  if (!error) return null;

  return (
    <div role="alert" className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3 text-xs text-foreground sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-2">
        <AlertCircle size={14} className="mt-0.5 shrink-0 text-muted-foreground" />
        <p className="min-w-0 break-words">Could not load the live user directory. {error}</p>
      </div>
      <button type="button" onClick={onRetry} className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 self-start rounded-md border border-border bg-background px-2.5 font-medium hover:bg-muted sm:self-auto">
        <RefreshCw size={12} /> Retry
      </button>
    </div>
  );
}
