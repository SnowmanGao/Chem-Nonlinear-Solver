import type { SolverAlgorithm } from '../kernel/types.ts';
import { EFFORT_LABELS, type EffortLevel, type InputMode, type ModelOption } from './types.ts';

export interface SlashMenuItem {
  id: string;
  label: string;
  insertText: string;
  hint?: string;
  hasChildren?: boolean;
  /** True for registered-but-invalid commands (/about, /help, /language) */
  isInvalidDemo?: boolean;
  /** Execute immediately when selected with Enter */
  executeImmediately?: boolean;
}

export interface SlashMenuState {
  level: 1 | 2;
  parentLabel?: string;
  items: SlashMenuItem[];
}

export type SlashExecutionResult =
  | {
      kind: 'set_mode';
      mode: InputMode;
      toast: string;
    }
  | {
      kind: 'set_solver';
      solver: SolverAlgorithm;
      toast: string;
    }
  | {
      kind: 'set_model';
      model: string;
      toast: string;
    }
  | {
      kind: 'set_effort';
      effort: EffortLevel;
      toast: string;
    }
  | {
      kind: 'open_sub_menu';
      nextInput: string;
    }
  | {
      kind: 'invalid';
      toast: string;
    };

const VALID_MODES: InputMode[] = ['formal', 'natural'];
const VALID_SOLVERS: SolverAlgorithm[] = ['newton', 'secant', 'wegstein'];
const VALID_EFFORTS: EffortLevel[] = ['low', 'medium', 'high'];

const SOLVER_LABELS: Record<SolverAlgorithm, string> = {
  newton: '牛顿法 (Newton)',
  secant: '割线法 (Secant)',
  wegstein: '韦格斯坦法 (Wegstein)',
};

const LEVEL1_ITEMS: SlashMenuItem[] = [
  {
    id: 'mode',
    label: '/mode',
    insertText: '/mode ',
    hint: 'formal | natural',
    hasChildren: true,
  },
  {
    id: 'solver',
    label: '/solver',
    insertText: '/solver ',
    hint: 'newton | secant | wegstein',
    hasChildren: true,
  },
  {
    id: 'llm-model',
    label: '/llm model',
    insertText: '/llm model ',
    hint: '切换底层模型',
    hasChildren: true,
  },
  {
    id: 'llm-effort',
    label: '/llm effort',
    insertText: '/llm effort ',
    hint: 'low | medium | high',
    hasChildren: true,
  },
  {
    id: 'about',
    label: '/about',
    insertText: '/about',
    hint: '关于',
    isInvalidDemo: true,
    executeImmediately: true,
  },
  {
    id: 'help',
    label: '/help',
    insertText: '/help',
    hint: '帮助',
    isInvalidDemo: true,
    executeImmediately: true,
  },
  {
    id: 'language',
    label: '/language',
    insertText: '/language',
    hint: '语言',
    isInvalidDemo: true,
    executeImmediately: true,
  },
];

function fuzzyMatch(query: string, target: string): boolean {
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (!q) return true;
  if (t.includes(q)) return true;
  let qi = 0;
  for (let i = 0; i < t.length && qi < q.length; i += 1) {
    if (t[i] === q[qi]) qi += 1;
  }
  return qi === q.length;
}

export function isSlashCommandText(raw: string): boolean {
  return raw.trimStart().startsWith('/');
}

/**
 * Computes two-level slash autocomplete items for the current input string.
 */
export function getSlashMenuState(
  rawInput: string,
  models: ModelOption[]
): SlashMenuState {
  const trimmedStart = rawInput.trimStart();
  if (!trimmedStart.startsWith('/')) {
    return { level: 1, items: [] };
  }

  const lower = trimmedStart.toLowerCase();

  // Level 2: /mode <arg>
  if (lower.startsWith('/mode ')) {
    const arg = trimmedStart.slice(6).trim().toLowerCase();
    const items: SlashMenuItem[] = [
      {
        id: 'mode-formal',
        label: 'formal',
        insertText: '/mode formal',
        hint: '形式语言模式',
        executeImmediately: true,
      },
      {
        id: 'mode-natural',
        label: 'natural',
        insertText: '/mode natural',
        hint: '自然语言模式',
        executeImmediately: true,
      },
    ].filter((item) => fuzzyMatch(arg, item.label) || fuzzyMatch(arg, item.hint ?? ''));
    return { level: 2, parentLabel: '/mode', items };
  }

  // Level 2: /solver <arg>
  if (lower.startsWith('/solver ')) {
    const arg = trimmedStart.slice(8).trim().toLowerCase();
    const items: SlashMenuItem[] = VALID_SOLVERS.map((s) => ({
      id: `solver-${s}`,
      label: s,
      insertText: `/solver ${s}`,
      hint: SOLVER_LABELS[s],
      executeImmediately: true,
    })).filter((item) => fuzzyMatch(arg, item.label) || fuzzyMatch(arg, item.hint ?? ''));
    return { level: 2, parentLabel: '/solver', items };
  }

  // Level 2: /llm model <arg>
  if (lower.startsWith('/llm model ')) {
    const arg = trimmedStart.slice(11).trim().toLowerCase();
    const items: SlashMenuItem[] = models
      .map((m) => ({
        id: `model-${m.id}`,
        label: m.id,
        insertText: `/llm model ${m.id}`,
        hint: m.label,
        executeImmediately: true,
      }))
      .filter((item) => fuzzyMatch(arg, item.label) || fuzzyMatch(arg, item.hint ?? ''));
    return { level: 2, parentLabel: '/llm model', items };
  }

  // Level 2: /llm effort <arg>
  if (lower.startsWith('/llm effort ')) {
    const arg = trimmedStart.slice(12).trim().toLowerCase();
    const hints: Record<EffortLevel, string> = {
      low: '低 · 快速响应',
      medium: '中 · 均衡推理',
      high: '高 · 深度推理',
    };
    const items: SlashMenuItem[] = VALID_EFFORTS.map((e) => ({
      id: `effort-${e}`,
      label: e,
      insertText: `/llm effort ${e}`,
      hint: hints[e],
      executeImmediately: true,
    })).filter((item) => fuzzyMatch(arg, item.label) || fuzzyMatch(arg, item.hint ?? ''));
    return { level: 2, parentLabel: '/llm effort', items };
  }

  // Level 2: /llm <subcommand>
  if (lower.startsWith('/llm ')) {
    const arg = trimmedStart.slice(5).trim().toLowerCase();
    const items: SlashMenuItem[] = [
      {
        id: 'llm-model',
        label: 'model',
        insertText: '/llm model ',
        hint: '切换底层大模型',
        hasChildren: true,
      },
      {
        id: 'llm-effort',
        label: 'effort',
        insertText: '/llm effort ',
        hint: '调节推理深度',
        hasChildren: true,
      },
    ].filter((item) => fuzzyMatch(arg, item.label));
    return { level: 2, parentLabel: '/llm', items };
  }

  // Level 1 fuzzy filter
  const query = trimmedStart.trimEnd().toLowerCase();
  const items = LEVEL1_ITEMS.filter(
    (item) => fuzzyMatch(query, item.label) || fuzzyMatch(query.slice(1), item.label.slice(1))
  );
  return { level: 1, items };
}

/**
 * Executes a slash command after applying `trimEnd()` per Spec 5.1.
 * Never mutates AI conversation context or sends to backend.
 */
export function executeSlashCommand(
  rawInput: string,
  currentMode: InputMode,
  models: ModelOption[]
): SlashExecutionResult {
  // Spec 5.1: apply trimEnd() before tokenization and matching
  const cleaned = rawInput.trimStart().trimEnd();
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || !tokens[0].startsWith('/')) {
    return { kind: 'invalid', toast: '指令无效' };
  }

  const cmd = tokens[0].toLowerCase();

  // Explicitly invalid commands per Spec 5.2
  if (cmd === '/about' || cmd === '/help' || cmd === '/language') {
    return { kind: 'invalid', toast: '指令无效' };
  }

  if (cmd === '/mode') {
    if (tokens.length === 1) {
      const next: InputMode = currentMode === 'formal' ? 'natural' : 'formal';
      return {
        kind: 'set_mode',
        mode: next,
        toast: `已切换至${next === 'formal' ? '形式语言' : '自然语言'}模式`,
      };
    }
    if (tokens.length === 2) {
      const target = tokens[1].toLowerCase() as InputMode;
      if (VALID_MODES.includes(target)) {
        return {
          kind: 'set_mode',
          mode: target,
          toast: `已切换至${target === 'formal' ? '形式语言' : '自然语言'}模式`,
        };
      }
    }
    return { kind: 'invalid', toast: '指令无效' };
  }

  if (cmd === '/solver') {
    if (tokens.length === 1) {
      return { kind: 'open_sub_menu', nextInput: '/solver ' };
    }
    if (tokens.length === 2) {
      const target = tokens[1].toLowerCase() as SolverAlgorithm;
      if (VALID_SOLVERS.includes(target)) {
        return {
          kind: 'set_solver',
          solver: target,
          toast: `默认算法已设为 ${SOLVER_LABELS[target]}`,
        };
      }
    }
    return { kind: 'invalid', toast: '指令无效' };
  }

  if (cmd === '/llm') {
    if (tokens.length === 1) {
      return { kind: 'open_sub_menu', nextInput: '/llm ' };
    }
    const sub = tokens[1].toLowerCase();
    if (sub === 'model') {
      if (tokens.length === 2) {
        return { kind: 'open_sub_menu', nextInput: '/llm model ' };
      }
      const targetModel = tokens.slice(2).join(' ');
      const matched = models.find(
        (m) => m.id.toLowerCase() === targetModel.toLowerCase()
      );
      if (matched) {
        return {
          kind: 'set_model',
          model: matched.id,
          toast: `底层模型已切换为 ${matched.label}`,
        };
      }
      // Also allow custom model name if user typed an explicit non-empty model id
      if (targetModel.length > 0 && !targetModel.includes(' ')) {
        return {
          kind: 'set_model',
          model: targetModel,
          toast: `底层模型已切换为 ${targetModel}`,
        };
      }
      return { kind: 'invalid', toast: '指令无效' };
    }

    if (sub === 'effort') {
      if (tokens.length === 2) {
        return { kind: 'open_sub_menu', nextInput: '/llm effort ' };
      }
      if (tokens.length === 3) {
        const target = tokens[2].toLowerCase() as EffortLevel;
        if (VALID_EFFORTS.includes(target)) {
          return {
            kind: 'set_effort',
            effort: target,
            toast: `推理深度已设为 ${EFFORT_LABELS[target]}`,
          };
        }
      }
      return { kind: 'invalid', toast: '指令无效' };
    }

    return { kind: 'invalid', toast: '指令无效' };
  }

  // Any unregistered /xxx command
  return { kind: 'invalid', toast: '指令无效' };
}
