export function exceedsDocumentSizeLimit(text: string, limitMB: number): boolean {
  return Buffer.byteLength(text, "utf8") > limitMB * 1024 * 1024;
}
