import { handleAnalyze } from "@/server/handlers/roundtable-analyze";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function POST(request: Request) {
  return handleAnalyze(request, createNodeRuntimeContext(request));
}
