import { Resolver } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIPv4 } from 'node:net';
import sharp from 'sharp';

const maximumBytes = 4 * 1024 * 1024;
const blocked = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) blocked.addSubnet(address, prefix, 'ipv4');

export function previewDestination(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash
    || !/^(?:[a-z0-9-]+\.)+(?:cdninstagram\.com|fbcdn\.net)$/.test(url.hostname)) {
    throw new Error('Unsupported Instagram image location.');
  }
  return url;
}

export function previewResponseAllowed(status: number | undefined, contentType: string, length: number) {
  return status === 200 && /^image\/(jpeg|png|webp)(?:;|$)/i.test(contentType) && !(length > maximumBytes);
}

export async function downloadPreview(value: string, resolve = (host: string) => new Resolver({ timeout: 1500, tries: 1 }).resolve4(host)) {
  const url = previewDestination(value);
  const addresses = await resolve(url.hostname);
  if (!addresses.length || addresses.some((address) => !isIPv4(address) || blocked.check(address, 'ipv4'))) {
    throw new Error('Unusable Instagram image location.');
  }
  // Pin the vetted IPv4 address to the TLS socket while retaining the original host for SNI and TLS verification.
  const bytes = await new Promise<Buffer>((resolveImage, reject) => {
    const signal = AbortSignal.timeout(4500);
    const req = request(url, { family: 4, agent: false, signal, lookup: (_host, _options, callback) => callback(null, addresses[0]!, 4) }, (res) => {
      if (!previewResponseAllowed(res.statusCode, String(res.headers['content-type']), Number(res.headers['content-length']))) {
        res.destroy();
        reject(new Error('Instagram image unavailable.'));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size <= maximumBytes) chunks.push(chunk);
        else res.destroy(new Error('Instagram image too large.'));
      });
      res.on('end', () => resolveImage(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
  return normalizePreview(bytes);
}

export async function normalizePreview(bytes: Buffer) {
  if (bytes.length > maximumBytes) throw new Error('Instagram image too large.');
  const image = sharp(bytes, { limitInputPixels: 12_000_000, failOn: 'warning' });
  const { format, pages } = await image.metadata();
  if (!['jpeg', 'png', 'webp'].includes(format ?? '') || (pages && pages !== 1)) throw new Error('Unsupported Instagram image.');
  return image.rotate().resize(480, 480, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 78 }).timeout({ seconds: 2 }).toBuffer();
}
