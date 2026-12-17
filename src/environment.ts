/**
 * Target Bachs Elements origin loaded inside the isolated mobile WebView.
 */
export class BachsEnvironment {
  readonly origin: string;
  private readonly parsed: URL;

  private constructor(parsed: URL) {
    this.parsed = parsed;
    this.origin = parsed.origin;
  }

  /** Production Bachs Elements (`https://checkout.bachs.io`). */
  static readonly live = new BachsEnvironment(new URL('https://checkout.bachs.io'));

  /** Sandbox Bachs Elements (`https://sandbox-checkout.bachs.io`). */
  static readonly sandbox = new BachsEnvironment(new URL('https://sandbox-checkout.bachs.io'));

  /** Custom Elements origin (for local development or staging). */
  static custom(origin: string): BachsEnvironment {
    const parsed = new URL(origin);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '10.0.2.2');
    if (!isHttps && !isLocalHttp) {
      throw new Error('BachsEnvironment requires HTTPS (or localhost/127.0.0.1/10.0.2.2 for local development).');
    }
    return new BachsEnvironment(parsed);
  }

  /** Direct top-level `/elements/mobile` URL loaded inside the WebView. */
  get mobileElementsUrl(): string {
    return `${this.origin}/elements/mobile`;
  }

  matchesOrigin(url: string): boolean {
    try {
      const candidate = new URL(url);
      return (
        candidate.protocol === this.parsed.protocol &&
        candidate.hostname === this.parsed.hostname &&
        candidate.port === this.parsed.port
      );
    } catch {
      return false;
    }
  }
}
