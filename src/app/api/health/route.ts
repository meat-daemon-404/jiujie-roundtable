import { handleHealth } from "@/server/handlers/health";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function GET(request: Request) {
  return handleHealth(request, createNodeRuntimeContext(request));
}
