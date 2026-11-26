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
  const onAuthChangeRef = useRef(onAuthChange);

  useEffect(() => {
    onAuthChangeRef.current = onAuthChange;
  }, [onAuthChange]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/zhihu/me")
      .then((r) => r.json())
      .then((d: { configured?: boolean; authenticated?: boolean; user?: ZhihuUserProfile | null }) => {
        if (cancelled) return;
        const nextUser = d.authenticated && d.user ? d.user : null;
        setAuth({
          loaded: true,
          configured: Boolean(d.configured),
          authenticated: Boolean(d.authenticated),
          user: nextUser,
        });
        onAuthChangeRef.current?.(nextUser);
      })
      .catch(() => {
        if (cancelled) return;
        setAuth((prev) => ({ ...prev, loaded: true }));
        onAuthChangeRef.current?.(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/zhihu/logout", { method: "POST" });
    setAuth((prev) => ({ ...prev, authenticated: false, user: null }));
    onAuthChangeRef.current?.(null);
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
          onClick={handleLogout}
          className="text-slate-400 hover:text-slate-700"
        >
          退出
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
      title="12 月 5 日创建黑客松项目领取 OAuth App ID / Key 后自动启用"
      className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500"
    >
      知乎登录（12/5 开放）
    </span>
  );
}
