import { handleHotDilemmas } from "@/server/handlers/hot-dilemmas";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function GET(request: Request) {
  return handleHotDilemmas(request, createNodeRuntimeContext(request));
}
