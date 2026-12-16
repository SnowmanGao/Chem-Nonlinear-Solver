import { describe, expect, it } from 'vitest';
import { executeSlashCommand, getSlashMenuState } from '../lib/slashCommands.ts';
import { DEFAULT_MODELS } from '../lib/types.ts';

describe('slashCommands parser & two-level autocomplete', () => {
  it('supports trimEnd() and mode flipping / explicit mode selection', () => {
    const flip = executeSlashCommand('/mode   ', 'formal', DEFAULT_MODELS);
    expect(flip.kind).toBe('set_mode');
    if (flip.kind === 'set_mode') expect(flip.mode).toBe('natural');

    const toFormal = executeSlashCommand('/mode formal  ', 'natural', DEFAULT_MODELS);
    expect(toFormal.kind).toBe('set_mode');
    if (toFormal.kind === 'set_mode') expect(toFormal.mode).toBe('formal');
  });

  it('parses /solver, /llm model, and /llm effort with trimEnd()', () => {
    const solverRes = executeSlashCommand('/solver wegstein   ', 'formal', DEFAULT_MODELS);
    expect(solverRes.kind).toBe('set_solver');
    if (solverRes.kind === 'set_solver') expect(solverRes.solver).toBe('wegstein');

    const modelRes = executeSlashCommand('/llm model gemini-4-neon  ', 'natural', DEFAULT_MODELS);
    expect(modelRes.kind).toBe('set_model');
    if (modelRes.kind === 'set_model') expect(modelRes.model).toBe('gemini-4-neon');

    const effortRes = executeSlashCommand('/llm effort high ', 'natural', DEFAULT_MODELS);
    expect(effortRes.kind).toBe('set_effort');
    if (effortRes.kind === 'set_effort') expect(effortRes.effort).toBe('high');
  });

  it('includes /about, /help, /language in menu but executes them as invalid', () => {
    const rootMenu = getSlashMenuState('/', DEFAULT_MODELS);
    const labels = rootMenu.items.map((i) => i.label);
    expect(labels).toContain('/about');
    expect(labels).toContain('/help');
    expect(labels).toContain('/language');

    for (const invalidCmd of ['/about', '/help ', '/language  ', '/unknown_xyz']) {
      const res = executeSlashCommand(invalidCmd, 'formal', DEFAULT_MODELS);
      expect(res.kind).toBe('invalid');
      if (res.kind === 'invalid') {
        expect(res.toast).toBe('指令无效');
      }
    }
  });

  it('expands level-2 menus for /solver and /llm subcommands', () => {
    const solverSub = getSlashMenuState('/solver ', DEFAULT_MODELS);
    expect(solverSub.level).toBe(2);
    expect(solverSub.items.map((i) => i.label)).toEqual(['newton', 'secant', 'wegstein']);

    const effortSub = getSlashMenuState('/llm effort ', DEFAULT_MODELS);
    expect(effortSub.level).toBe(2);
    expect(effortSub.items.map((i) => i.label)).toEqual(['low', 'medium', 'high']);
  });
});
