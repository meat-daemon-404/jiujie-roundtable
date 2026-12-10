import { handleConvene } from "@/server/handlers/roundtable-convene";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function POST(request: Request) {
  return handleConvene(request, createNodeRuntimeContext(request));
}
