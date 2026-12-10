import { handleOpen } from "@/server/handlers/roundtable-open";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function POST(request: Request) {
  return handleOpen(request, createNodeRuntimeContext(request));
}
