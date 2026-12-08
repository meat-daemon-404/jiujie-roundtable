"use client";

import { useEffect, useRef, useState } from "react";
import { LogIn, LogOut } from "lucide-react";
import { toast } from "sonner";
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
  const [logoutError, setLogoutError] = useState(false);
  const [avatarFailedPath, setAvatarFailedPath] = useState<string | null>(null);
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
    setLogoutError(false);
    try {
      const res = await fetch("/api/auth/zhihu/logout", { method: "POST" });
      if (!res.ok) {
        setLogoutError(true);
        toast.error("退出登录失败，请稍后重试");
        return;
      }
      setAuth((prev) => ({ ...prev, authenticated: false, user: null }));
      onAuthChangeRef.current?.(null);
      toast.success("已退出知乎账号");
    } catch {
      // Keep authenticated badge intact when server logout fails so UI matches HttpOnly cookie
      setLogoutError(true);
      toast.error("退出登录失败，请稍后重试");
    } finally {
      setLoggingOut(false);
    }
  };

  if (!auth.loaded) {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-8 w-[88px] rounded-md bg-[#F6F7F9]"
      />
    );
  }

  if (auth.authenticated && auth.user) {
    const showAvatar =
      Boolean(auth.user.avatarPath) && avatarFailedPath !== auth.user.avatarPath;
    return (
      <div className="flex min-h-8 min-w-0 max-w-full items-center gap-1 text-xs sm:gap-2">
        {showAvatar && auth.user.avatarPath && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={auth.user.avatarPath}
            alt=""
            width={22}
            height={22}
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailedPath(auth.user?.avatarPath ?? null)}
            className="h-[22px] w-[22px] shrink-0 rounded-full object-cover ring-1 ring-[#EBEBEB]"
          />
        )}
        <span
          className="min-w-0 max-w-[56px] truncate font-medium text-[#191B1F] sm:max-w-[120px]"
          title={auth.user.headline?.trim() ? auth.user.headline : auth.user.fullname}
        >
          {auth.user.fullname}
        </span>
        <button
          type="button"
          disabled={loggingOut}
          aria-label={loggingOut ? "退出中" : logoutError ? "重试退出" : "退出知乎账号"}
          title={loggingOut ? "退出中…" : logoutError ? "重试退出" : "退出知乎账号"}
          onClick={handleLogout}
          className={`tactile-btn inline-flex min-h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 disabled:opacity-40 sm:px-2 ${
            logoutError
              ? "font-medium text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              : "text-[#8590A6] hover:bg-[#F6F7F9] hover:text-[#0066FF]"
          }`}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0 sm:h-3 sm:w-3" strokeWidth={1.85} aria-hidden="true" />
          <span className="hidden sm:inline">{loggingOut ? "退出中…" : logoutError ? "重试" : "退出"}</span>
        </button>
      </div>
    );
  }

  if (auth.configured) {
    return (
      <a
        href="/api/auth/zhihu/login"
        title="登录知乎账号：自动带入个人简介匹配过来人，并署名你的专属决策卡"
        className="tactile-btn inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-md border border-[#0066FF] bg-white px-2 py-1 text-xs font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.06] sm:gap-1.5 sm:px-3 sm:py-1.5"
      >
        <LogIn className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
        <span className="sm:hidden">登录</span>
        <span className="hidden sm:inline">知乎登录</span>
      </a>
    );
  }

  return (
    <span
      title="当前无需登录即可完整体验圆桌与本地档案，接入知乎 OAuth 凭证后将自动开启账号同步"
      className="hidden items-center px-2 py-1 text-[11px] font-medium text-[#8590A6] sm:inline-flex"
    >
      免登录体验
    </span>
  );
}
