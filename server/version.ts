import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Product name and version from package.json (source tree, dist-server/ build or the Docker image). */
function readPackage(): { name: string; version: string } {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const dir of [join(here, '..'), join(here, '../..'), process.cwd()]) {
    const file = join(dir, 'package.json');
    if (!existsSync(file)) continue;
    try {
      const pkg = JSON.parse(readFileSync(file, 'utf8'));
      if (pkg?.version) return { name: String(pkg.name ?? 'gohigh'), version: String(pkg.version) };
    } catch {
      /* try the next candidate */
    }
  }
  return { name: 'gohigh', version: '0.0.0' };
}

const pkg = readPackage();

export const APP_NAME = 'HyperLevel';
export const APP_PACKAGE = pkg.name;
export const APP_VERSION = pkg.version;

/** AGPL-3.0 §13 source offer: SOURCE_URL (an https repo address) at GIT_COMMIT when that is set. Null when unset or not https. */
export function sourceHref(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = String(env.SOURCE_URL ?? '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[^\s"'<>]+$/.test(url)) return null;
  const commit = String(env.GIT_COMMIT ?? '').trim();
  return /^[0-9a-f]{7,40}$/i.test(commit) ? `${url}/tree/${commit}` : url;
}

/**
 * WAR_ROOM_URL: the agency's War Room, a separate private app (rodi-platform). Only this link lives here, never its
 * code, so the War Room stays out of this AGPL repo. Null when unset or not https.
 */
export function warRoomHref(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = String(env.WAR_ROOM_URL ?? '').trim();
  return /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null;
}
