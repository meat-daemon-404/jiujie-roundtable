export const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_EXTRACTED_TEXT_CHARS = 10_000;

const SUPPORTED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
const SUPPORTED_TEXT_EXT = /\.(txt|md|markdown|csv|json|log)$/i;

export function isSupportedImageFile(file: Pick<File, "type" | "name">): boolean {
  if (SUPPORTED_IMAGE_TYPES.has(file.type.toLowerCase())) return true;
  return /\.(png|jpe?g|webp)$/i.test(file.name);
}

export function isSupportedTextFile(file: Pick<File, "type" | "name">): boolean {
  if (file.type.toLowerCase().startsWith("text/")) return true;
  if (file.type.toLowerCase() === "application/json") return true;
  return SUPPORTED_TEXT_EXT.test(file.name);
}

/**
 * Defense-in-depth PII scrubber for extracted notes/documents before placing into dilemma input:
 * masks mainland mobile numbers, emails, and 18-digit national IDs while keeping salary/year figures intact.
 */
export function redactBasicPii(raw: string): string {
  return raw
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, "[手机号已脱敏]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[邮箱已脱敏]")
    .replace(/(?<!\d)\d{17}[\dXx](?!\d)/g, "[证件号已脱敏]")
    .trim();
}

export function isValidImageDataUrl(raw: string): boolean {
  return (
    raw.length <= 750_000 &&
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw)
  );
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1080,
  quality = 0.82
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("图片读取失败，请换一张清晰截图"));
      el.src = objectUrl;
    });
    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("浏览器暂不支持图片压缩处理");
    }
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length > 680_000) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.64);
    }
    if (!isValidImageDataUrl(dataUrl)) {
      throw new Error("图片体积过大，请裁剪后重试");
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
