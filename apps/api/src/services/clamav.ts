import net from 'node:net';
import { AppError } from '../errors.js';

export interface ScanResult {
  clean: boolean;
  signature?: string;
}
export interface Scanner {
  scan(data: Buffer): Promise<ScanResult>;
  ping(): Promise<boolean>;
}

/** clamd INSTREAM client over TCP. Fails closed: an unreachable scanner rejects the upload. */
export class ClamdScanner implements Scanner {
  constructor(
    private host: string,
    private port: number,
    private timeoutMs = 60_000,
  ) {}

  private session(write: (s: net.Socket) => void): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port });
      const chunks: Buffer[] = [];
      socket.setTimeout(this.timeoutMs, () => socket.destroy(new Error('clamd timeout')));
      socket.on('connect', () => write(socket));
      socket.on('data', (c) => chunks.push(c));
      socket.on('error', reject);
      socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim()));
    });
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.session((s) => s.write('zPING\0'))) === 'PONG';
    } catch {
      return false;
    }
  }

  async scan(data: Buffer): Promise<ScanResult> {
    let reply: string;
    try {
      reply = await this.session((s) => {
        s.write('zINSTREAM\0');
        for (let i = 0; i < data.length; i += 65536) {
          const part = data.subarray(i, i + 65536);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(part.length);
          s.write(len);
          s.write(part);
        }
        s.write(Buffer.alloc(4)); // zero-length chunk ends the stream
      });
    } catch (err) {
      throw new AppError(503, 'scanner_unavailable', `Malware scanner unavailable: ${(err as Error).message}`);
    }
    if (reply.endsWith('OK')) return { clean: true };
    const m = /stream: (.+) FOUND$/.exec(reply);
    if (m) return { clean: false, signature: m[1] };
    throw new AppError(503, 'scanner_error', `Unexpected scanner reply: ${reply}`);
  }
}
