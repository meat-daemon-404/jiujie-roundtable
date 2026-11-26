"use client";

import { useEffect, useState } from "react";
import type { Locale } from "@/lib/i18n/messages";
import type { ZhihuUserProfile } from "@/lib/zhihu/oauth";

interface AuthState {
  loaded: boolean;
  configured: boolean;
  authenticated: boolean;
  user: ZhihuUserProfile | null;
}

export function ZhihuAuthBadge({ locale = "zh" }: { locale?: Locale }) {
  const [auth, setAuth] = useState<AuthState>({
    loaded: false,
    configured: false,
    authenticated: false,
    user: null,
  });

  useEffect(() => {
    fetch("/api/auth/zhihu/me")
      .then((r) => r.json())
      .then((d: { configured?: boolean; authenticated?: boolean; user?: ZhihuUserProfile | null }) => {
        setAuth({
          loaded: true,
          configured: Boolean(d.configured),
          authenticated: Boolean(d.authenticated),
          user: d.user ?? null,
        });
      })
      .catch(() => {
        setAuth((prev) => ({ ...prev, loaded: true }));
      });
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/zhihu/logout", { method: "POST" });
    setAuth((prev) => ({ ...prev, authenticated: false, user: null }));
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
        <span className="font-medium text-slate-800">{auth.user.fullname}</span>
        <button
          type="button"
          onClick={handleLogout}
          className="text-slate-400 hover:text-slate-700"
        >
          {locale === "en" ? "Sign out" : "退出"}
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
        {locale === "en" ? "Sign in with Zhihu" : "知乎账号登录"}
      </a>
    );
  }

  return (
    <span
      title={
        locale === "en"
          ? "Unlocks on Dec 5 when Hackathon OAuth credentials open"
          : "12 月 5 日创建黑客松项目领取 OAuth App ID / Key 后自动启用"
      }
      className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500"
    >
      {locale === "en" ? "Zhihu OAuth (Opens 12/5)" : "知乎登录（12/5 开放）"}
    </span>
  );
}
