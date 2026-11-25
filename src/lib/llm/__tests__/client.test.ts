import { describe, expect, it } from "vitest";
import { parseLooseJson } from "../client";

describe("parseLooseJson", () => {
  it("parses plain JSON and markdown-fenced JSON cleanly", () => {
    expect(parseLooseJson<{ ok: boolean }>('{"ok": true}')).toEqual({ ok: true });
    expect(parseLooseJson<{ a: number }>('```json\n{"a": 42}\n```')).toEqual({ a: 42 });
    expect(parseLooseJson<{ msg: string }>("```\n{\"msg\":\"hi\"}\n```")).toEqual({ msg: "hi" });
  });
});
