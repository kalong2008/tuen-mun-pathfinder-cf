import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaFilePdf } from "react-icons/fa";

const reconnectPath = "/api/canva/oauth/start";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; urls: string[] }
  | { status: "error"; message: string; reconnectUrl?: string };

export function CanvaPdfButton({
  url,
  className,
  canReconnect,
}: {
  url: string;
  className: string;
  canReconnect: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={`canva-pdf-trigger ${className}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <FaFilePdf className="h-4 w-4 shrink-0" aria-hidden="true" />
        下載簡報 PDF
      </button>
      {open
        ? createPortal(
            <CanvaPdfDialog url={url} canReconnect={canReconnect} onClose={() => setOpen(false)} />,
            document.body,
          )
        : null}
    </>
  );
}

function CanvaPdfDialog({
  url,
  canReconnect,
  onClose,
}: {
  url: string;
  canReconnect: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const load = async () => {
      try {
        const response = await fetch(url, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        const payload: unknown = await response.json().catch(() => null);
        if (!active) return;
        if (!response.ok) {
          setState({ status: "error", ...errorFrom(payload) });
          return;
        }
        const urls = urlsFrom(payload);
        if (urls.length === 0) {
          setState({ status: "error", message: "無法匯出 Canva PDF。" });
          return;
        }
        setState({ status: "ready", urls });
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ status: "error", message: "無法匯出 Canva PDF，請再試一次。" });
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, url]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.focus();

    const focusable = () => {
      if (!dialog) return [] as HTMLElement[];
      return [...dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter((element) => !element.hasAttribute("disabled"));
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      event.stopPropagation();
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!dialog?.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first?.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    if (state.status !== "ready") return;
    dialogRef.current?.querySelector<HTMLAnchorElement>("a[href]")?.focus();
  }, [state]);

  const title = titleFor(state);

  return (
    <div className="canva-pdf-overlay">
      <div aria-hidden="true" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="canva-pdf-title"
        aria-describedby="canva-pdf-status"
        aria-busy={state.status === "loading"}
        tabIndex={-1}
        className="relative z-10 w-full max-w-sm rounded-2xl bg-white p-6 pr-14 text-gray-900 shadow-xl outline-none"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉"
          className="absolute right-3 top-3 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
        >
          <X className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
        </button>
        <h2 id="canva-pdf-title" className="m-0 text-lg font-semibold">
          {title}
        </h2>
        <div id="canva-pdf-status" role="status" aria-live="polite" className="mt-3">
          <CanvaPdfStatus
            state={state}
            canReconnect={canReconnect}
            onRetry={() => {
              setState({ status: "loading" });
              setAttempt((value) => value + 1);
            }}
          />
        </div>
      </div>
    </div>
  );
}

function CanvaPdfStatus({
  state,
  canReconnect,
  onRetry,
}: {
  state: LoadState;
  canReconnect: boolean;
  onRetry: () => void;
}) {
  switch (state.status) {
    case "loading":
      return (
        <div className="flex items-center gap-3">
          <span className="canva-pdf-spinner" aria-hidden="true" />
          <p className="m-0 text-sm text-gray-600">Canva 正在準備檔案，請稍候。匯出需要一些時間。</p>
        </div>
      );
    case "ready":
      return (
        <div className="space-y-3">
          <p className="m-0 text-sm text-gray-600">請開啟下面的連結。</p>
          <div className="flex flex-col items-start gap-2">
            {state.urls.map((href, index) => (
              <a
                key={href}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="download-button inline-flex items-center gap-2"
              >
                <FaFilePdf className="h-4 w-4 shrink-0" aria-hidden="true" />
                {state.urls.length === 1 ? "開啟簡報 PDF" : `開啟簡報 PDF ${index + 1}`}
              </a>
            ))}
          </div>
        </div>
      );
    case "error":
      return (
        <div className="space-y-3">
          <p className="m-0 text-sm text-gray-600">{state.message}</p>
          <div className="flex flex-col items-start gap-2">
            {state.message !== "找不到這份簡報。" ? (
              <button type="button" className="download-button" onClick={onRetry}>
                再試一次
              </button>
            ) : null}
            {canReconnect && state.reconnectUrl ? (
              <a href={state.reconnectUrl} className="text-sm font-medium text-blue-700 underline-offset-4 hover:text-blue-900 hover:underline">
                連接 Canva
              </a>
            ) : null}
          </div>
        </div>
      );
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

function titleFor(state: LoadState): string {
  switch (state.status) {
    case "loading":
      return "正在匯出簡報 PDF";
    case "ready":
      return "簡報 PDF 已準備好";
    case "error":
      return "無法匯出簡報 PDF";
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

function errorFrom(payload: unknown): { message: string; reconnectUrl?: string } {
  if (!payload || typeof payload !== "object") return { message: "無法匯出 Canva PDF。" };
  const record = payload as { error?: unknown; reconnectUrl?: unknown };
  const reconnectUrl = record.reconnectUrl === reconnectPath ? record.reconnectUrl : undefined;
  if (record.error === "Not found") return { message: "找不到這份簡報。", reconnectUrl };
  if (typeof record.error === "string" && record.error.trim()) return { message: record.error, reconnectUrl };
  return { message: "無法匯出 Canva PDF。", reconnectUrl };
}

function urlsFrom(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const urls = (payload as { urls?: unknown }).urls;
  if (!Array.isArray(urls)) return [];
  return urls.flatMap((value) => {
    if (typeof value !== "string") return [];
    const allowed = allowedCanvaDownloadUrl(value);
    return allowed ? [allowed] : [];
  });
}

function allowedCanvaDownloadUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (url.hostname !== "canva.com" && !url.hostname.endsWith(".canva.com")) return null;
    return url.toString();
  } catch {
    return null;
  }
}
