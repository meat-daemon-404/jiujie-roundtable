"use client";

import { useEffect, useRef, useState } from "react";
import type { ZhihuUserProfile } from "@/lib/zhihu/oauth";

interface AuthState {
  loaded: boolean;
  configured: boolean;
  authenticated: boolean;
  user: ZhihuUserProfile | null;
}

export function ZhihuAuthBadge({
  onAuthChange,
}: {
  onAuthChange?: (user: ZhihuUserProfile | null) => void;
} = {}) {
  const [auth, setAuth] = useState<AuthState>({
    loaded: false,
    configured: false,
    authenticated: false,
    user: null,
  });
  const [loggingOut, setLoggingOut] = useState(false);
  const onAuthChangeRef = useRef(onAuthChange);

  useEffect(() => {
    onAuthChangeRef.current = onAuthChange;
  }, [onAuthChange]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/zhihu/me", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: { configured?: boolean; authenticated?: boolean; user?: ZhihuUserProfile | null } | null
        ) => {
          if (controller.signal.aborted) return;
          if (!d) {
            setAuth((prev) => ({ ...prev, loaded: true }));
            onAuthChangeRef.current?.(null);
            return;
          }
          const nextUser = d.authenticated && d.user ? d.user : null;
          setAuth({
            loaded: true,
            configured: Boolean(d.configured),
            authenticated: Boolean(d.authenticated),
            user: nextUser,
          });
          onAuthChangeRef.current?.(nextUser);
        }
      )
      .catch(() => {
        if (controller.signal.aborted) return;
        setAuth((prev) => ({ ...prev, loaded: true }));
        onAuthChangeRef.current?.(null);
      });
    return () => {
      controller.abort();
    };
  }, []);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/zhihu/logout", { method: "POST" });
    } catch {
      // Clear local client badge state even if network hiccups
    } finally {
      setLoggingOut(false);
      setAuth((prev) => ({ ...prev, authenticated: false, user: null }));
      onAuthChangeRef.current?.(null);
    }
  };

  if (!auth.loaded) return null;

  if (auth.authenticated && auth.user) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-xs shadow-xs">
        {auth.user.avatarPath && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={auth.user.avatarPath}
            alt={auth.user.fullname}
            width={20}
            height={20}
            className="h-5 w-5 rounded-full object-cover"
          />
        )}
        <span
          className="font-medium text-slate-800"
          title={auth.user.headline?.trim() ? auth.user.headline : undefined}
        >
          {auth.user.fullname}
        </span>
        <button
          type="button"
          disabled={loggingOut}
          onClick={handleLogout}
          className="text-slate-400 hover:text-slate-700 disabled:opacity-40"
        >
          {loggingOut ? "退出中…" : "退出"}
        </button>
      </div>
    );
  }

  if (auth.configured) {
    return (
      <a
        href="/api/auth/zhihu/login"
        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-xs font-medium text-sky-700 transition hover:bg-sky-100"
      >
        知乎账号登录
      </a>
    );
  }

  return (
    <span
      title="当前无需登录即可完整体验圆桌与本地档案，接入知乎 OAuth 凭证后将自动开启账号同步"
      className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500"
    >
      免登录体验中
    </span>
  );
}
