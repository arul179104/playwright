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

import { test, expect } from './playwright-test-fixtures';
import fs from 'fs';
import path from 'path';

test('should cache http responses across runs', async ({ runInlineTest, server }, testInfo) => {
  const cacheDir = testInfo.outputPath('.network-cache');
  let hits = 0;
  server.setRoute('/data', (req, res) => {
    ++hits;
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('cached payload');
  });

  const files = {
    'playwright.config.ts': `export default { httpCache: { dir: ${JSON.stringify(cacheDir)} } };`,
    'a.test.ts': `
      import { test, expect } from '@playwright/test';
      test('load', async ({ page }) => {
        const response = await page.goto('${server.PREFIX}/data');
        expect(await response.text()).toBe('cached payload');
      });
    `,
  };

  const result1 = await runInlineTest(files, { workers: 1 });
  expect(result1.exitCode).toBe(0);
  expect(hits).toBe(1);
  expect(fs.existsSync(path.join(cacheDir, 'index.jsonl'))).toBe(true);
  expect(JSON.parse(fs.readFileSync(path.join(cacheDir, 'meta.json'), 'utf8')).version).toBe(1);

  const hitsAfterRecord = hits;
  const result2 = await runInlineTest(files, { workers: 1 });
  expect(result2.exitCode).toBe(0);
  expect(hits).toBe(hitsAfterRecord); // Served entirely from cache, no new server hit.

  fs.writeFileSync(path.join(cacheDir, 'meta.json'), JSON.stringify({ version: 999 }));
  const result3 = await runInlineTest(files, { workers: 1 });
  expect(result3.exitCode).toBe(0);
  expect(hits).toBe(hitsAfterRecord + 1); // Went back to the server.
});

test('should cache https responses via MITM', async ({ runInlineTest, httpsServer }, testInfo) => {
  const cacheDir = testInfo.outputPath('.network-cache');
  let hits = 0;
  httpsServer.setRoute('/secure', (req, res) => {
    ++hits;
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('secure payload');
  });

  const files = {
    'playwright.config.ts': `export default { httpCache: { dir: ${JSON.stringify(cacheDir)} } };`,
    'a.test.ts': `
      import { test, expect } from '@playwright/test';
      test('load', async ({ page }) => {
        const response = await page.goto('${httpsServer.PREFIX}/secure');
        expect(await response.text()).toBe('secure payload');
      });
    `,
  };

  const result1 = await runInlineTest(files, { workers: 1 });
  expect(result1.exitCode).toBe(0);
  expect(hits).toBe(1); // Proxy terminated TLS, fetched once, cached.

  const hitsAfterRecord = hits;
  const result2 = await runInlineTest(files, { workers: 1 });
  expect(result2.exitCode).toBe(0);
  expect(hits).toBe(hitsAfterRecord); // Replayed from cache over HTTPS, no new hit.
});

test('should coalesce concurrent identical requests into one upstream fetch', async ({ runInlineTest, server }, testInfo) => {
  const cacheDir = testInfo.outputPath('.network-cache');
  let hits = 0;
  server.setRoute('/slow', (req, res) => {
    ++hits;
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('slow payload');
    }, 300);
  });

  const result = await runInlineTest({
    'playwright.config.ts': `export default { httpCache: { dir: ${JSON.stringify(cacheDir)} } };`,
    'a.test.ts': `
      import { test, expect } from '@playwright/test';
      test('parallel', async ({ page }) => {
        await page.goto('${server.EMPTY_PAGE}');
        const bodies = await page.evaluate(() => Promise.all(
          Array.from({ length: 8 }, () => fetch('${server.PREFIX}/slow').then(r => r.text()))));
        expect(bodies).toEqual(Array(8).fill('slow payload'));
      });
    `,
  }, { workers: 1 });

  expect(result.exitCode).toBe(0);
  expect(hits).toBe(1); // 8 concurrent misses coalesced into a single upstream fetch.
});

test('should only cache requests matching the filter', async ({ runInlineTest, server }, testInfo) => {
  const cacheDir = testInfo.outputPath('.network-cache');
  let assets = 0;
  let api = 0;
  server.setRoute('/assets/logo', (req, res) => { ++assets; res.end('logo'); });
  server.setRoute('/api/data', (req, res) => { ++api; res.end('data'); });

  const files = {
    'playwright.config.ts': `export default { httpCache: { dir: ${JSON.stringify(cacheDir)}, match: '**/assets/**' } };`,
    'a.test.ts': `
      import { test, expect } from '@playwright/test';
      test('load', async ({ page }) => {
        await page.goto('${server.EMPTY_PAGE}');
        await page.evaluate(async () => {
          await fetch('${server.PREFIX}/assets/logo').then(r => r.text());
          await fetch('${server.PREFIX}/api/data').then(r => r.text());
        });
      });
    `,
  };

  await runInlineTest(files, { workers: 1 });
  expect(assets).toBe(1);
  expect(api).toBe(1);

  await runInlineTest(files, { workers: 1 });
  expect(assets).toBe(1); // Matched the filter -> served from cache.
  expect(api).toBe(2);    // Not matched -> always hits the network.
});

test('should not start the proxy without httpCache', async ({ runInlineTest }) => {
  const result = await runInlineTest({
    'playwright.config.ts': `export default {};`,
    'a.test.ts': `
      import { test, expect } from '@playwright/test';
      test('no proxy', async ({ page }) => {
        expect(process.env.PLAYWRIGHT_TEST_CACHE_PROXY).toBeUndefined();
      });
    `,
  }, { workers: 1 });
  expect(result.exitCode).toBe(0);
  expect(result.passed).toBe(1);
});

test('should route requests to multiple caches by match', async ({ runInlineTest, server }, testInfo) => {
  const apiDir = testInfo.outputPath('.cache-api');
  const assetsDir = testInfo.outputPath('.cache-assets');
  let assets = 0;
  let api = 0;
  let other = 0;
  server.setRoute('/assets/logo', (req, res) => { ++assets; res.end('logo'); });
  server.setRoute('/api/data', (req, res) => { ++api; res.end('data'); });
  server.setRoute('/other', (req, res) => { ++other; res.end('other'); });

  const files = {
    'playwright.config.ts': `export default { httpCache: [
      { dir: ${JSON.stringify(apiDir)}, match: '**/api/**' },
      { dir: ${JSON.stringify(assetsDir)}, match: '**/assets/**' },
    ] };`,
    'a.test.ts': `
      import { test, expect } from '@playwright/test';
      test('load', async ({ page }) => {
        await page.goto('${server.EMPTY_PAGE}');
        await page.evaluate(async () => {
          await fetch('${server.PREFIX}/assets/logo').then(r => r.text());
          await fetch('${server.PREFIX}/api/data').then(r => r.text());
          await fetch('${server.PREFIX}/other').then(r => r.text());
        });
      });
    `,
  };

  await runInlineTest(files, { workers: 1 });
  expect(assets).toBe(1);
  expect(api).toBe(1);
  expect(other).toBe(1);
  // Each matching request landed in its own cache directory.
  expect(fs.existsSync(path.join(apiDir, 'index.jsonl'))).toBe(true);
  expect(fs.existsSync(path.join(assetsDir, 'index.jsonl'))).toBe(true);

  await runInlineTest(files, { workers: 1 });
  expect(assets).toBe(1); // Served from the assets cache.
  expect(api).toBe(1);    // Served from the api cache.
  expect(other).toBe(2);  // Matched no cache -> hits the network again.
});
