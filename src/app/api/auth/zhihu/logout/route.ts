import { handleAuthLogout } from "@/server/handlers/auth-zhihu";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function POST(request: Request) {
  return handleAuthLogout(request, createNodeRuntimeContext(request));
}
