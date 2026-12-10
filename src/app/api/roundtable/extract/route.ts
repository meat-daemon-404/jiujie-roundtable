import { handleExtract } from "@/server/handlers/roundtable-extract";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function POST(request: Request) {
  return handleExtract(request, createNodeRuntimeContext(request));
}
