import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/http/request-guard";
import { streamOpenRoundtable } from "@/lib/roundtable/pipeline/open";
import type { RuntimeContext } from "../runtime";

const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

export async function handleOpen(request: Request, rt: RuntimeContext): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "拒绝跨站调用。" }, { status: 403 });
  }
  const rl = checkRequestRateLimit(request, "open", 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return Response.json(
      { error: `开桌请求过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const parsed = await readJsonWithLimit<{
    rawInput?: unknown;
    questionUrl?: unknown;
    preferredTopicKind?: unknown;
    followUpNote?: unknown;
    preferPresetId?: unknown;
    toneMode?: unknown;
  }>(request, 24 * 1024);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }
  const body = parsed.data;

  const rawInput = typeof body.rawInput === "string" ? body.rawInput.trim() : "";
  if (rawInput.length < 4) {
    return Response.json(
      { error: "请至少用 4 个字简单描述一下你的纠结，或直接粘贴一条知乎问题链接。" },
      { status: 400 }
    );
  }
  if (rawInput.length > 800) {
    return Response.json(
      { error: "描述请控制在 800 字以内，便于刘看山快速提炼核心分歧。" },
      { status: 400 }
    );
  }

  const questionUrl =
    typeof body.questionUrl === "string" ? body.questionUrl.trim() || undefined : undefined;
  const preferredTopicKind =
    body.preferredTopicKind === "public_debate" || body.preferredTopicKind === "personal_choice"
      ? body.preferredTopicKind
      : undefined;
  const followUpNote =
    typeof body.followUpNote === "string"
      ? body.followUpNote.trim().slice(0, 400) || undefined
      : undefined;
  const preferPresetId =
    typeof body.preferPresetId === "string"
      ? body.preferPresetId.trim().slice(0, 64) || undefined
      : undefined;
  const toneMode: "calm" | "warm_night" | undefined =
    body.toneMode === "warm_night" ? "warm_night" : body.toneMode === "calm" ? "calm" : undefined;

  const encoder = new TextEncoder();
  const streamAbort = new AbortController();
  const handleRequestAbort = () => {
    streamAbort.abort();
  };
  if (request.signal.aborted) {
    streamAbort.abort();
  } else {
    request.signal.addEventListener("abort", handleRequestAbort, { once: true });
  }

  const SSE_KEEPALIVE_INTERVAL_MS = 10_000;
  const keepaliveFrame = encoder.encode(": keepalive\n\n");
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  const clearKeepalive = () => {
    if (keepaliveTimer !== null) {
      clearInterval(keepaliveTimer);
      keepaliveTimer = null;
    }
  };

  const stream = new ReadableStream({
    async start(controller) {
      keepaliveTimer = setInterval(() => {
        if (streamAbort.signal.aborted) {
          clearKeepalive();
          return;
        }
        try {
          controller.enqueue(keepaliveFrame);
        } catch {
          clearKeepalive();
        }
      }, SSE_KEEPALIVE_INTERVAL_MS);

      try {
        for await (const event of streamOpenRoundtable({
          rawInput,
          questionUrl,
          preferredTopicKind,
          followUpNote,
          preferPresetId,
          toneMode,
          rt,
          signal: streamAbort.signal,
        })) {
          if (streamAbort.signal.aborted) break;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        }
      } catch (err) {
        if (!streamAbort.signal.aborted) {
          console.error(
            "[/api/roundtable/open] stream error:",
            err instanceof Error ? err.message : err
          );
          try {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ type: "error", message: "圆桌开场受阻，请点击重试或稍后再试。" })}\n\n`
              )
            );
          } catch {
            // Ignore if client already disconnected
          }
        }
      } finally {
        clearKeepalive();
        streamAbort.abort();
        request.signal.removeEventListener("abort", handleRequestAbort);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      }
    },
    cancel() {
      clearKeepalive();
      streamAbort.abort();
      request.signal.removeEventListener("abort", handleRequestAbort);
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
