"use client";

export const MAX_ORIGINAL_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_COMPRESSED_IMAGE_BYTES = 600 * 1024; // 600 KB
export const MAX_IMAGE_WIDTH = 1280;
export const MAX_IMAGE_HEIGHT = 1920;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export interface PreparedImagePayload {
  rawQrPayload: string | null;
  qrDecodedFromOriginal: boolean;
  imageBase64: string;
  imageMimeType: "image/jpeg";
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

export class ImagePreparationError extends Error {
  readonly code:
    | "UNSUPPORTED_IMAGE_TYPE"
    | "FILE_TOO_LARGE_15MB"
    | "CANVAS_UNAVAILABLE"
    | "IMAGE_DECODE_FAILED"
    | "COMPRESSED_EXCEEDS_600KB";

  constructor(
    code: ImagePreparationError["code"],
    message: string
  ) {
    super(message);
    this.name = "ImagePreparationError";
    this.code = code;
  }
}

let zxingConfigured = false;

async function decodeQrFromOriginalFile(file: File): Promise<string | null> {
  try {
    const zxing = await import("zxing-wasm/reader");
    if (!zxingConfigured) {
      zxing.prepareZXingModule({
        overrides: {
          locateFile: (path: string) =>
            path.endsWith(".wasm") ? "/wasm/zxing_reader.wasm" : path,
        },
      });
      zxingConfigured = true;
    }

    const results = await zxing.readBarcodes(file, {
      formats: ["QRCode"],
      tryHarder: true,
      maxNumberOfSymbols: 1,
    });

    const text = results[0]?.text?.trim();
    return text && text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new ImagePreparationError(
          "IMAGE_DECODE_FAILED",
          "Could not decode image file in browser"
        )
      );
    };
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIndex = result.indexOf(",");
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => {
      reject(
        new ImagePreparationError(
          "IMAGE_DECODE_FAILED",
          "Failed to serialize compressed image"
        )
      );
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Enforces ADR-002 Constraints #1 & #2:
 * 1) Validates <= 15MB and supported MIME type.
 * 2) Runs self-hosted `zxing-wasm` on the ORIGINAL uncompressed image first.
 * 3) Compresses via <canvas> respecting maxWidth <= 1280 and maxHeight <= 1920 to < 600KB JPEG.
 */
export async function prepareQrAndCompressedImage(
  file: File
): Promise<PreparedImagePayload> {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    throw new ImagePreparationError(
      "UNSUPPORTED_IMAGE_TYPE",
      "Only JPEG, PNG, and WebP screenshots are supported"
    );
  }

  if (file.size > MAX_ORIGINAL_IMAGE_BYTES) {
    throw new ImagePreparationError(
      "FILE_TOO_LARGE_15MB",
      "Image exceeds 15MB client safety cap"
    );
  }

  // Step 1: Decode QR from original uncompressed image before canvas resizing
  const rawQrPayload = await decodeQrFromOriginalFile(file);

  // Step 2: Compress proportionally inside 1280x1920 bounding box under 600KB
  const img = await loadImageElement(file);
  const baseScale = Math.min(
    1,
    MAX_IMAGE_WIDTH / Math.max(1, img.naturalWidth || img.width),
    MAX_IMAGE_HEIGHT / Math.max(1, img.naturalHeight || img.height)
  );

  let targetWidth = Math.max(
    1,
    Math.round((img.naturalWidth || img.width) * baseScale)
  );
  let targetHeight = Math.max(
    1,
    Math.round((img.naturalHeight || img.height) * baseScale)
  );

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new ImagePreparationError(
      "CANVAS_UNAVAILABLE",
      "2D canvas context is unavailable"
    );
  }

  const qualities = [0.84, 0.72, 0.6, 0.48, 0.36];
  const dimensionScales = [1, 0.78, 0.6];

  let selectedBlob: Blob | null = null;
  let finalWidth = targetWidth;
  let finalHeight = targetHeight;

  for (const dimScale of dimensionScales) {
    finalWidth = Math.max(1, Math.round(targetWidth * dimScale));
    finalHeight = Math.max(1, Math.round(targetHeight * dimScale));
    canvas.width = finalWidth;
    canvas.height = finalHeight;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, finalWidth, finalHeight);
    ctx.drawImage(img, 0, 0, finalWidth, finalHeight);

    for (const quality of qualities) {
      const blob = await canvasToJpegBlob(canvas, quality);
      if (blob && blob.size <= MAX_COMPRESSED_IMAGE_BYTES) {
        selectedBlob = blob;
        break;
      }
    }
    if (selectedBlob) {
      break;
    }
  }

  if (!selectedBlob) {
    throw new ImagePreparationError(
      "COMPRESSED_EXCEEDS_600KB",
      "Compressed screenshot still exceeds 600KB limit"
    );
  }

  const imageBase64 = await blobToBase64(selectedBlob);

  return {
    rawQrPayload,
    qrDecodedFromOriginal: rawQrPayload !== null,
    imageBase64,
    imageMimeType: "image/jpeg",
    originalBytes: file.size,
    compressedBytes: selectedBlob.size,
    width: finalWidth,
    height: finalHeight,
  };
}
