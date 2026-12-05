import { CLI_APPS } from './cli_apps';
import type { Endpoint } from '../types';

/** Deterministic candidate order. An explicit override never silently falls
 * through to a different installation or account. Only known CLI entrypoints,
 * never the desktop GUI executable, are considered. */
export function localCliCandidates(kind: Endpoint['kind'], home: string, platform: string, binaryPath?: string): string[] {
  if (kind === 'custom-api') return [];
  if (binaryPath?.trim()) return [binaryPath.trim()];
  const name = CLI_APPS[kind].command;
  const paths = [name, `${home}/.local/bin/${name}`,
    ...(kind === 'opencode-cli' ? [`${home}/.opencode/bin/opencode`] : []),
    ...(kind === 'pi-cli' ? [`${home}/.pi/agent/bin/pi`] : []),
    ...(kind === 'grok-cli' ? [`${home}/.grok/bin/grok`] : []),
    `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`, `${home}/.npm-global/bin/${name}`];
  if (platform === 'darwin' && kind === 'codex-cli') {
    for (const root of ['/Applications', `${home}/Applications`]) {
      paths.push(`${root}/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`);
    }
  }
  return [...new Set(paths)];
}
