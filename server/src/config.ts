import IPCIDR from 'ip-cidr';

export interface Config {
  port: number;
  authToken: string | null;
  ssrfAllowlist: string[]; // CIDR or hostname patterns
  maxPayloadSize: number;
  idleTimeout: number; // ms
  dataDir: string;
}

function parseAllowlist(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(',').map(s => s.trim()).filter(Boolean);
}

export function loadConfig(): Config {
  return {
    port: parseInt(process.env.PORT || '8080', 10),
    authToken: process.env.AUTH_TOKEN || null,
    ssrfAllowlist: parseAllowlist(process.env.SSRF_ALLOWLIST),
    maxPayloadSize: parseInt(process.env.MAX_PAYLOAD_SIZE || '1048576', 10), // 1MB
    idleTimeout: parseInt(process.env.IDLE_TIMEOUT || '300000', 10), // 5 min
    dataDir: process.env.DATA_DIR || './data',
  };
}

export function isHostAllowed(host: string, allowlist: string[]): boolean {
  // Empty allowlist = allow all (for MVP)
  if (allowlist.length === 0) return true;
  
  for (const pattern of allowlist) {
    // Check if it's a CIDR
    if (pattern.includes('/')) {
      try {
        const cidr = new IPCIDR(pattern);
        if (cidr.contains(host)) return true;
      } catch {
        // Not a valid CIDR, skip
      }
    } else if (pattern.includes('*')) {
      // Simple wildcard matching for hostnames
      const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
      if (regex.test(host)) return true;
    } else {
      // Exact match
      if (host === pattern) return true;
    }
  }
  
  return false;
}

export const config = loadConfig();
