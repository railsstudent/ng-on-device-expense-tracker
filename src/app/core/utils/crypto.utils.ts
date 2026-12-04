const HEX_RADIX = 16;

/**
 * Generates a SHA-256 hash string for a given message in an SSR-safe manner,
 * utilizing the browser's SubtleCrypto API if available.
 *
 * @param message The input string to hash.
 * @param win Reference to the browser Window object (from Angular WINDOW token).
 * @returns SHA-256 hex string, or null on failure/lack of support.
 */
export async function sha256(message: string, win: Window | null): Promise<string | null> {
  if (!win?.crypto?.subtle) {
    return null;
  }

  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(message);
    const hashBuffer = await win.crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((byte) => byte.toString(HEX_RADIX).padStart(2, '0')).join('');
  } catch (err) {
    console.error('Error generating SHA-256 hash:', err);
    return null;
  }
}
