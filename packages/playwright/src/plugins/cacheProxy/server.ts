/**
 * Copyright (c) Microsoft Corporation.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import http from 'http';
import https from 'https';
import net from 'net';

import { generateSelfSignedCertificate } from '@utils/crypto';
import { httpHappyEyeballsAgent, httpsHappyEyeballsAgent } from '@utils/happyEyeballs';
import { createHttpServer, createHttpsServer, startHttpServer } from '@utils/network';
import { urlMatches } from '@isomorphic/urlMatch';

import { ResponseCache } from './cache';

import type { CachedResponse } from './cache';
import type { URLMatch } from '@isomorphic/urlMatch';

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'proxy-connection']);

export type CacheEntry = { dir: string, match: URLMatch | undefined };

export class CacheProxy {
  private _caches: { cache: ResponseCache, match: URLMatch | undefined }[];
  private _httpServer: http.Server;
  private _httpsServer: https.Server;
  private _inflight = new Map<string, Promise<CachedResponse>>();

  constructor(entries: CacheEntry[]) {
    this._caches = entries.map(entry => ({ cache: new ResponseCache(entry.dir), match: entry.match }));
    const { cert, key } = generateSelfSignedCertificate();

    this._httpServer = createHttpServer((req, res) => this._onRequest(req, res, false));
    this._httpServer.on('connect', (req, socket, head) => this._onConnect(req, socket as net.Socket, head));
    this._httpServer.on('upgrade', (req, socket, head) => this._onUpgrade(req, socket as net.Socket, head, false));
    this._httpsServer = createHttpsServer({ cert, key }, (req, res) => this._onRequest(req, res, true));
    this._httpsServer.on('upgrade', (req, socket, head) => this._onUpgrade(req, socket as net.Socket, head, true));
  }

  async start(): Promise<string> {
    await Promise.all(this._caches.map(entry => entry.cache.load()));
    await startHttpServer(this._httpServer, { host: '127.0.0.1', port: 0 });
    const address = this._httpServer.address() as net.AddressInfo;
    return `http://127.0.0.1:${address.port}`;
  }

  async stop() {
    await Promise.all([
      new Promise<void>(resolve => this._httpServer.close(() => resolve())),
      new Promise<void>(resolve => this._httpsServer.close(() => resolve())),
    ]);
    await Promise.all(this._caches.map(entry => entry.cache.flush()));
  }

  private _onConnect(req: http.IncomingMessage, socket: net.Socket, head: Buffer) {
    socket.on('error', () => {});
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head && head.length)
      socket.unshift(head);
    this._httpsServer.emit('connection', socket);
  }

  private async _onRequest(req: http.IncomingMessage, res: http.ServerResponse, isTls: boolean) {
    const url = isTls ? `https://${req.headers.host}${req.url}` : (req.url || '');
    const method = req.method || 'GET';

    const cache = method === 'GET' ? this._cacheForUrl(url) : undefined;
    if (!cache) {
      this._passThrough(req, res, url, method);
      return;
    }

    const key = ResponseCache.key('GET', url);
    const cached = await cache.get(key);
    if (cached) {
      writeResponse(res, cached);
      return;
    }

    let response: CachedResponse;
    try {
      response = await this._fetchCoalesced(key, url, req.headers);
    } catch {
      res.writeHead(502);
      res.end();
      return;
    }
    if (response.status >= 200 && response.status <= 299)
      await cache.set(key, url, response).catch(() => {});
    writeResponse(res, response);
  }

  private _cacheForUrl(url: string): ResponseCache | undefined {
    // First matching cache wins, so more specific caches should be listed first.
    return this._caches.find(entry => urlMatches(undefined, url, entry.match))?.cache;
  }

  private _fetchCoalesced(key: string, url: string, headers: http.IncomingHttpHeaders): Promise<CachedResponse> {
    let promise = this._inflight.get(key);
    if (!promise) {
      promise = fetchUpstream(url, headers).finally(() => this._inflight.delete(key));
      this._inflight.set(key, promise);
    }
    return promise;
  }

  private _passThrough(req: http.IncomingMessage, res: http.ServerResponse, url: string, method: string) {
    const upstream = requestUpstream(url, method, forwardHeaders(req.headers));
    upstream.on('response', proxyRes => {
      res.writeHead(proxyRes.statusCode || 502, filterHeadersFlat(proxyRes.rawHeaders));
      proxyRes.pipe(res);
    });
    upstream.on('error', () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
  }

  private _onUpgrade(req: http.IncomingMessage, socket: net.Socket, head: Buffer, isTls: boolean) {
    // WebSockets and other upgrades are tunnelled, never cached.
    socket.on('error', () => {});
    const target = new URL(isTls ? `https://${req.headers.host}${req.url}` : (req.url || ''));
    const upstream = net.connect({ host: target.hostname, port: Number(target.port) || (isTls ? 443 : 80) }, () => {
      const lines = [`${req.method} ${target.pathname}${target.search} HTTP/1.1`];
      for (const [name, value] of Object.entries(req.headers))
        lines.push(`${name}: ${Array.isArray(value) ? value.join(', ') : value}`);
      upstream.write(lines.join('\r\n') + '\r\n\r\n');
      if (head && head.length)
        upstream.write(head);
      socket.pipe(upstream);
      upstream.pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
  }
}

function forwardHeaders(headers: http.IncomingHttpHeaders): http.OutgoingHttpHeaders {
  const result: http.OutgoingHttpHeaders = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined && !HOP_BY_HOP.has(name.toLowerCase()))
      result[name] = value;
  }
  return result;
}

function fetchUpstream(url: string, headers: http.IncomingHttpHeaders): Promise<CachedResponse> {
  return new Promise((resolve, reject) => {
    const request = requestUpstream(url, 'GET', forwardHeaders(headers));
    request.on('response', res => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode || 502,
        statusText: res.statusMessage || '',
        headers: pairsFromRaw(res.rawHeaders).filter(([name]) => !HOP_BY_HOP.has(name.toLowerCase())),
        body: Buffer.concat(chunks),
      }));
      res.on('error', reject);
    });
    request.on('error', reject);
    request.end();
  });
}

function requestUpstream(url: string, method: string, headers: http.OutgoingHttpHeaders): http.ClientRequest {
  const parsed = new URL(url);
  const isHttps = parsed.protocol === 'https:';
  const mod = isHttps ? https : http;
  return mod.request(parsed, {
    method,
    headers,
    agent: isHttps ? httpsHappyEyeballsAgent : httpHappyEyeballsAgent,
    rejectUnauthorized: false,
  });
}

function writeResponse(res: http.ServerResponse, cached: CachedResponse) {
  const raw: string[] = [];
  for (const [name, value] of cached.headers) {
    const lower = name.toLowerCase();
    if (HOP_BY_HOP.has(lower) || lower === 'content-length')
      continue;
    raw.push(name, value);
  }
  raw.push('Content-Length', String(cached.body.length));
  res.writeHead(cached.status, cached.statusText || undefined, raw);
  res.end(cached.body);
}

function filterHeadersFlat(rawHeaders: string[]): string[] {
  const result: string[] = [];
  for (const [name, value] of pairsFromRaw(rawHeaders)) {
    if (!HOP_BY_HOP.has(name.toLowerCase()))
      result.push(name, value);
  }
  return result;
}

function pairsFromRaw(rawHeaders: string[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i + 1 < rawHeaders.length; i += 2)
    pairs.push([rawHeaders[i], rawHeaders[i + 1]]);
  return pairs;
}
