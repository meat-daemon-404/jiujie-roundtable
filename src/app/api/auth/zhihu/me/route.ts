import { handleAuthMe } from "@/server/handlers/auth-zhihu";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function GET(request: Request) {
  return handleAuthMe(request, createNodeRuntimeContext(request));
}
