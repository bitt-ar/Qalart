/**
 * Bounded replay nonce cache for `/internal/dispatch`.
 * Rejects duplicate nonces seen within the active timestamp window while capping memory.
 */
export class NonceCache {
  private readonly maxEntries: number;
  private readonly windowMs: number;
  private readonly entries = new Map<string, number>();

  constructor(options: { maxEntries: number; windowMs: number }) {
    this.maxEntries = Math.max(1, options.maxEntries);
    this.windowMs = Math.max(1000, options.windowMs);
  }

  /**
   * Attempts to claim a nonce.
   * Returns `true` if newly accepted, `false` if already seen within the active window.
   */
  claim(nonce: string, nowMs = Date.now()): boolean {
    const trimmed = nonce.trim();
    if (!trimmed) return false;

    const existingExpiry = this.entries.get(trimmed);
    if (existingExpiry !== undefined && existingExpiry > nowMs) {
      return false;
    }

    // Prune expired entries lazily when nearing capacity.
    if (this.entries.size >= this.maxEntries) {
      for (const [key, expiresAt] of this.entries) {
        if (expiresAt <= nowMs) {
          this.entries.delete(key);
        }
      }
    }

    // If still full after pruning, evict the oldest insertion entry.
    while (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }

    this.entries.set(trimmed, nowMs + this.windowMs);
    return true;
  }

  get size(): number {
    return this.entries.size;
  }
}
