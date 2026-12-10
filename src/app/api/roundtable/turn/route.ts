import { handleTurn } from "@/server/handlers/roundtable-turn";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function POST(request: Request) {
  return handleTurn(request, createNodeRuntimeContext(request));
}
