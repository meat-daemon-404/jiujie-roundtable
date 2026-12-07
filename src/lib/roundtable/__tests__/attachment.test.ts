import { describe, expect, it } from "vitest";
import {
  isSupportedImageFile,
  isSupportedTextFile,
  isValidImageDataUrl,
  redactBasicPii,
} from "../attachment";

describe("attachment helpers", () => {
  it("recognizes supported image and text files cleanly while rejecting executables/PDFs", () => {
    expect(isSupportedImageFile({ type: "image/png", name: "offer.png" })).toBe(true);
    expect(isSupportedImageFile({ type: "", name: "chat.webp" })).toBe(true);
    expect(isSupportedImageFile({ type: "application/pdf", name: "resume.pdf" })).toBe(false);

    expect(isSupportedTextFile({ type: "text/plain", name: "notes.txt" })).toBe(true);
    expect(isSupportedTextFile({ type: "", name: "offers.md" })).toBe(true);
    expect(isSupportedTextFile({ type: "application/json", name: "data.json" })).toBe(true);
    expect(isSupportedTextFile({ type: "application/zip", name: "bundle.zip" })).toBe(false);
  });

  it("masks mainland mobile numbers, emails, and 18-digit IDs while preserving salary/year figures", () => {
    const raw =
      "32岁年薪45万，联系邮箱 hr@corp.example，手机 13812345678，身份证 11010119940101123X，纠结去大厂还是国企。";
    const scrubbed = redactBasicPii(raw);
    expect(scrubbed).toContain("32岁年薪45万");
    expect(scrubbed).toContain("[邮箱已脱敏]");
    expect(scrubbed).toContain("[手机号已脱敏]");
    expect(scrubbed).toContain("[证件号已脱敏]");
    expect(scrubbed).not.toContain("13812345678");
    expect(scrubbed).not.toContain("hr@corp.example");
    expect(scrubbed).not.toContain("11010119940101123X");
  });

  it("validates base64 image data URLs strictly by MIME type and payload ceiling", () => {
    expect(
      isValidImageDataUrl(
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8m0AAAAASUVORK5CYII="
      )
    ).toBe(true);
    expect(isValidImageDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe(false);
    expect(isValidImageDataUrl("https://evil.example/a.png")).toBe(false);
    expect(isValidImageDataUrl(`data:image/jpeg;base64,${"A".repeat(760_000)}`)).toBe(false);
  });
});
