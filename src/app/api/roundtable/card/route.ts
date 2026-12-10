import { handleCard } from "@/server/handlers/roundtable-card";
import { createNodeRuntimeContext } from "@/server/runtime";

export async function POST(request: Request) {
  return handleCard(request, createNodeRuntimeContext(request));
}
