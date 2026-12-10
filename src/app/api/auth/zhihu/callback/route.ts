import { handleAuthCallback } from "@/server/handlers/auth-zhihu";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function GET(request: Request) {
  return handleAuthCallback(request, createNodeRuntimeContext(request));
}
