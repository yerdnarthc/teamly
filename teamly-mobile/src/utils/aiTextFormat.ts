/**
 * Sanitizes AI-generated or dynamic UI copy so prohibited glyphs
 * (bullets "•", middle dots "·", em-dashes "—", arrows "→") and stray
 * markdown markers never render in the mobile interface.
 */
export function cleanAiText(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/\*\*|__|`/g, "")
    .replace(/[•·]/g, ", ")
    .replace(/\s*—\s*/g, ", ")
    .replace(/\s*→\s*/g, " to ")
    .replace(/^\s*[,;:\-]+\s*/gm, "")
    .replace(/,\s*,+/g, ",")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Formats an AI study recommendation into clean, scannable paragraphs
 * without AI-generated glyph artifacts.
 */
export function formatAiRecommendation(raw?: string | null): string[] {
  const cleaned = cleanAiText(raw);
  if (!cleaned) return [];

  const lines = cleaned
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length > 1) {
    return lines;
  }

  // Split single dense paragraph into readable sentence chunks when >1 sentence
  const sentences = cleaned
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);

  return sentences.length > 1 ? sentences : [cleaned];
}
