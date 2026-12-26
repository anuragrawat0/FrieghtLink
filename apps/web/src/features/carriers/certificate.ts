const kinds: Record<string, readonly [name: string, extension: string]> = { "application/pdf": ["PDF", "pdf"], "image/jpeg": ["JPEG", "jpg"], "image/png": ["PNG", "png"] };

export const certificateTypes = Object.keys(kinds);
export const certificateKind = (mimeType: string) => kinds[mimeType]?.[0] ?? "File";
export const certificateName = (mimeType: string) => `insurance${kinds[mimeType] ? `.${kinds[mimeType][1]}` : ""}`;
export const maxCertificateBytes = 10 * 1024 * 1024;
