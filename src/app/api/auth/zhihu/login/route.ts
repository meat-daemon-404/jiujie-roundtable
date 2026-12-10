import { handleAuthLogin } from "@/server/handlers/auth-zhihu";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function GET(request: Request) {
  return handleAuthLogin(request, createNodeRuntimeContext(request));
}
