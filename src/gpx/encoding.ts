export type SupportedGpxEncoding = "utf-8" | "iso-8859-1";

export interface DecodedGpx {
  readonly text: string;
  readonly sourceEncoding: SupportedGpxEncoding;
}

const XML_ENCODING_PATTERN = /^\s*<\?xml[^>]*\bencoding\s*=\s*["']([^"']+)["']/i;

function declaredEncoding(bytes: Uint8Array): string | null {
  const prefix = new TextDecoder("iso-8859-1").decode(bytes.slice(0, 256));
  return XML_ENCODING_PATTERN.exec(prefix)?.[1]?.toLowerCase() ?? null;
}

export function decodeGpxBytes(bytes: Uint8Array): DecodedGpx {
  const declaration = declaredEncoding(bytes);
  const hasUtf8Bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;

  if (declaration === null || declaration === "utf-8" || declaration === "utf8") {
    return {
      text: new TextDecoder("utf-8", { fatal: true }).decode(hasUtf8Bom ? bytes.slice(3) : bytes),
      sourceEncoding: "utf-8",
    };
  }

  if (declaration === "iso-8859-1" || declaration === "latin-1" || declaration === "latin1") {
    return {
      text: new TextDecoder("iso-8859-1", { fatal: true }).decode(bytes),
      sourceEncoding: "iso-8859-1",
    };
  }

  throw new Error(`Unsupported XML encoding: ${declaration}`);
}
