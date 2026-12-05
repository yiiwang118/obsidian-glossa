/** Only programs with a matching chat adapter can be selected. */
export const CLI_APPS = {
  'codex-cli': { command: 'codex', label: 'Codex' },
  'claude-code-cli': { command: 'claude', label: 'Claude Code' },
  'grok-cli': { command: 'grok', label: 'Grok' },
  'pi-cli': { command: 'pi', label: 'Pi' },
  'opencode-cli': { command: 'opencode', label: 'OpenCode' },
} as const;

export type CliKind = keyof typeof CLI_APPS;
export const CLI_KINDS = Object.keys(CLI_APPS) as CliKind[];
