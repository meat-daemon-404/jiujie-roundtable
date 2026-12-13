"use client";

import { toast } from "@/components/ToastHost";
import { deleteSavedRoundtable, restoreSavedRoundtable } from "./history";
import type { SavedRoundtableRecord } from "./types";

export function deleteWithUndo(history: readonly SavedRoundtableRecord[], id: string) {
  const removed = history.find((item) => item.id === id);
  if (!removed || !deleteSavedRoundtable(removed)) {
    toast.error("未能删除该圆桌档案，请刷新后重试");
    return;
  }
  toast.success("已删除该圆桌档案", {
    action: {
      label: "撤销",
      onClick: () => {
        if (restoreSavedRoundtable(removed)) {
          toast.success("已恢复该圆桌档案");
        } else {
          toast.error("未能恢复该圆桌档案，请检查最新档案和存储空间");
        }
      },
    },
  });
}
