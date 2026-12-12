
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export interface FileValidationResult {
  valid: boolean;
  detectedMime?: AllowedMimeType;
  error?: string;
}

/**
 * Inspects file magic bytes (never trusts filename extensions alone),
 * enforces the 10 MB limit, and rejects PDFs containing JavaScript or embedded files.
 */
export function validateUploadedBytes(
  bytes: Uint8Array,
  declaredMime?: string
): FileValidationResult {
  if (bytes.byteLength === 0) {
    return { valid: false, error: "File is empty." };
  }
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      error: "File exceeds the 10 MB maximum upload limit.",
    };
  }

  let detectedMime: AllowedMimeType | null = null;

  // PDF: %PDF- (25 50 44 46 2D)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    detectedMime = "application/pdf";
  }
  // JPEG: FF D8 FF
  else if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    detectedMime = "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detectedMime = "image/png";
  }

  if (!detectedMime) {
    return {
      valid: false,
      error: "Unsupported file signature. Only PDF, JPEG, and PNG files are allowed.",
    };
  }

  if (declaredMime && declaredMime !== detectedMime) {
    return {
      valid: false,
      error: `File content (${detectedMime}) does not match declared type (${declaredMime}).`,
    };
  }

  if (detectedMime === "application/pdf") {
    const ascii = new TextDecoder("latin1").decode(bytes);
    const forbiddenPdfTokens = [
      "/JavaScript",
      "/JS",
      "/EmbeddedFile",
      "/Launch",
      "/OpenAction",
      "/AA",
    ];
    for (const token of forbiddenPdfTokens) {
      if (ascii.includes(token)) {
        return {
          valid: false,
          error: `PDF rejected for security: active or embedded content (${token}) is not permitted.`,
        };
      }
    }
  }

  return { valid: true, detectedMime };
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}

export interface ImageMetadataReport {
  hasExif: boolean;
  hasGps: boolean;
  hasTextChunks: boolean;
}

/** Looks for EXIF, GPS and text metadata without decoding the image. */
export function inspectImageMetadata(
  bytes: Uint8Array,
  mime: "image/jpeg" | "image/png"
): ImageMetadataReport {
  const report: ImageMetadataReport = { hasExif: false, hasGps: false, hasTextChunks: false };
  if (mime === "image/jpeg") {
    let i = 2;
    while (i + 3 < bytes.length && bytes[i] === 0xff) {
      const marker = bytes[i + 1]!;
      if (marker === 0xda || marker === 0xd9) break;
      const segLen = (bytes[i + 2]! << 8) | bytes[i + 3]!;
      const segEnd = Math.min(bytes.length, i + 2 + segLen);
      if (marker === 0xe1) {
        const isExif =
          bytes[i + 4] === 0x45 && bytes[i + 5] === 0x78 && bytes[i + 6] === 0x69 && bytes[i + 7] === 0x66;
        if (isExif) {
          report.hasExif = true;
          // GPSInfo IFD pointer tag 0x8825, in either byte order.
          for (let j = i + 10; j + 1 < segEnd; j++) {
            if ((bytes[j] === 0x88 && bytes[j + 1] === 0x25) || (bytes[j] === 0x25 && bytes[j + 1] === 0x88)) {
              report.hasGps = true;
              break;
            }
          }
        }
      }
      if (marker === 0xfe || (marker >= 0xe2 && marker <= 0xef)) report.hasTextChunks = true;
      i += 2 + segLen;
    }
    return report;
  }
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length =
      ((bytes[offset]! << 24) >>> 0) + (bytes[offset + 1]! << 16) + (bytes[offset + 2]! << 8) + bytes[offset + 3]!;
    const type = String.fromCharCode(bytes[offset + 4]!, bytes[offset + 5]!, bytes[offset + 6]!, bytes[offset + 7]!);
    if (type === "eXIf") report.hasExif = true;
    if (type === "tEXt" || type === "zTXt" || type === "iTXt") report.hasTextChunks = true;
    offset += 12 + length;
  }
  return report;
}

/**
 * Removes EXIF/XMP/ICC-adjacent APPn segments and comments from JPEGs, and
 * eXIf/tEXt/zTXt/iTXt chunks from PNGs — this removes GPS coordinates and camera details.
 * Works on 10 MB phone photos (no spread operators over large arrays).
 */
export function stripImageMetadata(
  bytes: Uint8Array,
  mime: "image/jpeg" | "image/png"
): Uint8Array {
  if (mime === "image/jpeg") {
    const parts: Uint8Array[] = [bytes.subarray(0, 2)];
    let i = 2;
    while (i + 1 < bytes.length) {
      if (bytes[i] !== 0xff) {
        parts.push(bytes.subarray(i));
        break;
      }
      const marker = bytes[i + 1]!;
      if (marker === 0xda) {
        parts.push(bytes.subarray(i)); // image data from Start-of-Scan onwards is kept intact
        break;
      }
      if (marker === 0xd9) {
        parts.push(bytes.subarray(i, i + 2));
        break;
      }
      if (i + 3 >= bytes.length) break;
      const segLen = (bytes[i + 2]! << 8) | bytes[i + 3]!;
      const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
      if (!isMetadata) parts.push(bytes.subarray(i, i + 2 + segLen));
      i += 2 + segLen;
    }
    return concat(parts);
  }

  const dropped = new Set(["eXIf", "tEXt", "zTXt", "iTXt"]);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length =
      ((bytes[offset]! << 24) >>> 0) + (bytes[offset + 1]! << 16) + (bytes[offset + 2]! << 8) + bytes[offset + 3]!;
    const type = String.fromCharCode(bytes[offset + 4]!, bytes[offset + 5]!, bytes[offset + 6]!, bytes[offset + 7]!);
    const total = 12 + length;
    if (offset + total > bytes.length) break;
    if (!dropped.has(type)) parts.push(bytes.subarray(offset, offset + total));
    offset += total;
  }
  return concat(parts);
}

export const KENYA_COUNTIES = [
  "Baringo", "Bomet", "Bungoma", "Busia", "Elgeyo-Marakwet", "Embu", "Garissa",
  "Homa Bay", "Isiolo", "Kajiado", "Kakamega", "Kericho", "Kiambu", "Kilifi",
  "Kirinyaga", "Kisii", "Kisumu", "Kitui", "Kwale", "Laikipia", "Lamu",
  "Machakos", "Makueni", "Mandera", "Marsabit", "Meru", "Migori", "Mombasa",
  "Murang'a", "Nairobi", "Nakuru", "Nandi", "Narok", "Nyamira", "Nyandarua",
  "Nyeri", "Samburu", "Siaya", "Taita-Taveta", "Tana River", "Tharaka-Nithi",
  "Trans Nzoia", "Turkana", "Uasin Gishu", "Vihiga", "Wajir", "West Pokot",
] as const;
