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
        className="inline-block h-8 w-[108px] rounded-xl border border-[#ebe1d0] bg-[#faf7f2]/80"
      />
    );
  }

  if (auth.authenticated && auth.user) {
    const showAvatar =
      Boolean(auth.user.avatarPath) && avatarFailedPath !== auth.user.avatarPath;
    return (
      <div className="flex min-h-8 min-w-0 max-w-full items-center gap-2 rounded-xl border border-[#dfd2be] bg-[#fffdf9] px-2.5 py-1 text-xs shadow-2xs">
        {showAvatar && auth.user.avatarPath && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={auth.user.avatarPath}
            alt=""
            width={20}
            height={20}
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailedPath(auth.user?.avatarPath ?? null)}
            className="h-5 w-5 shrink-0 rounded-full object-cover"
          />
        )}
        <span
          className="min-w-0 max-w-[120px] truncate font-medium text-[#292524]"
          title={auth.user.headline?.trim() ? auth.user.headline : auth.user.fullname}
        >
          {auth.user.fullname}
        </span>
        <button
          type="button"
          disabled={loggingOut}
          onClick={handleLogout}
          className={`tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 disabled:opacity-40 ${
            logoutError
              ? "font-medium text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              : "text-[#575049] hover:bg-[#f4ece0]/80 hover:text-[#1c1917]"
          }`}
        >
          <LogOut className="h-3 w-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
          <span>{loggingOut ? "退出中…" : logoutError ? "退出失败·重试" : "退出"}</span>
        </button>
      </div>
    );
  }

  if (auth.configured) {
    return (
      <a
        href="/api/auth/zhihu/login"
        title="登录知乎账号：自动带入个人简介匹配过来人，并署名你的专属决策卡"
        className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-[#1c1917]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#1c1917] hover:border-[#1763e8] hover:text-[#1763e8]"
      >
        <LogIn className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        <span>知乎账号登录</span>
      </a>
    );
  }

  return (
    <span
      title="当前无需登录即可完整体验圆桌与本地档案，接入知乎 OAuth 凭证后将自动开启账号同步"
      className="hidden min-h-8 items-center rounded-xl border border-[#dfd2be]/90 bg-[#faf7f2] px-3 py-1.5 text-[11px] font-medium text-[#6f6860] sm:inline-flex"
    >
      免登录体验中
    </span>
  );
}
