export class TokenEstimator {
  private static readonly AVERAGE_CHARS_PER_TOKEN = 3.8;

  public static estimate(text: string): number {
    if (!text) return 0;
    const clean = text.trim();
    return Math.ceil(clean.length / this.AVERAGE_CHARS_PER_TOKEN);
  }

  public static truncate(text: string, maxTokens: number): string {
    const estimated = this.estimate(text);
    if (estimated <= maxTokens) {
      return text;
    }
    const ratio = maxTokens / estimated;
    const targetLength = Math.floor(text.length * ratio);
    let slice = text.slice(0, targetLength);
    const lastSpace = slice.lastIndexOf(" ");

    if (lastSpace > targetLength * 0.8) {
      slice = slice.slice(0, lastSpace);
    }

    return slice.trim() + "... [TRUNCATED]";
  }
}