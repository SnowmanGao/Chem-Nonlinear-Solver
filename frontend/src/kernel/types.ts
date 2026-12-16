export type {
  IterationStep,
  SingleSolveResult,
  SolverAlgorithm,
  SolverConfig,
  SolveStatus,
} from './algorithm.ts';

import type {
  IterationStep,
  SingleSolveResult,
  SolverAlgorithm,
  SolverConfig,
  SolveStatus,
} from './algorithm.ts';

export type CandidateKind = 'exact' | 'sign_change' | 'local_min' | 'manual';

export interface RootCandidate {
  kind: CandidateKind;
  x0: number;
  x1?: number;
  bracket?: [number, number];
}

export interface MultiRootInput {
  algorithm: SolverAlgorithm;
  /** 隐式方程函数 f(x)（牛顿法、割线法必填；韦格斯坦法可省略，自动由 g(x) - x 构造） */
  f?: (x: number) => number;
  /** 可选解析导数 f'(x)（仅牛顿法使用，缺省时退回中心差分） */
  df?: ((x: number) => number) | null;
  /** 显式不动点函数 g(x)（韦格斯坦法必填，对应 x = g(x)） */
  g?: (x: number) => number;
  /** 粗扫区间 [a, b]，默认 [-10, 10] */
  interval?: [number, number];
  /** 粗扫网格段数 N，默认 1000（采样 N+1 个点） */
  gridCount?: number;
  /** 显式单初值模式：传入有限 x0 时直接单根求解，跳过粗扫 */
  x0?: number | null;
  /** 割线法可选第二初值（单初值模式有效；省略时自动扰动生成） */
  x1?: number | null;
  /** 是否对候选根执行 1 步中心差分牛顿抛光（仅残差下降时采纳），默认 true */
  enablePolish?: boolean;
  /** 局部法发散/失败且存在变号区间时是否启用 Brent/二分兜底，默认 true */
  enableFallback?: boolean;
  /** 多根合并去重间距阈值，默认 1e-8 */
  dedupeTolerance?: number;
  /** 底层算法参数 */
  solverConfig?: SolverConfig;
}

export interface RootSolution {
  root: number;
  residual: number;
  iterations: number;
  status: SolveStatus;
  algorithm: SolverAlgorithm;
  candidateKind: CandidateKind;
  usedFallback: boolean;
  polished: boolean;
  steps: IterationStep[];
  bracket?: [number, number];
  message?: string;
}

export interface ScanStats {
  sampleCount: number;
  validSamples: number;
  skippedNonFinite: number;
  candidateCount: number;
}

export interface MultiRootResult {
  mode: 'single' | 'multi';
  algorithm: SolverAlgorithm;
  interval: [number, number];
  gridCount: number;
  roots: RootSolution[];
  attempts: SingleSolveResult[];
  scanStats: ScanStats;
  message?: string;
}

export type ExpressionErrorCode =
  | 'EMPTY_EXPRESSION'
  | 'PARSE_ERROR'
  | 'COMPILE_ERROR'
  | 'REQUIRES_EXPLICIT_FIXED_POINT'
  | 'ENGINE_LOAD_ERROR';

export interface ImplicitCompileSuccess {
  ok: true;
  form: 'implicit';
  originalLatex: string;
  normalizedLatex: string;
  f: (x: number) => number;
  df: ((x: number) => number) | null;
  hasSymbolicDerivative: boolean;
}

export interface ExplicitFixedPointCompileSuccess {
  ok: true;
  form: 'explicit_fixed_point';
  originalLatex: string;
  normalizedLatex: string;
  rhsLatex: string;
  g: (x: number) => number;
  f: (x: number) => number;
}

export interface CompileFailure {
  ok: false;
  errorCode: ExpressionErrorCode;
  message: string;
}

export type ImplicitCompileResult = ImplicitCompileSuccess | CompileFailure;
export type ExplicitFixedPointCompileResult = ExplicitFixedPointCompileSuccess | CompileFailure;

export type ProgressCallback = (percent: number, stage: string) => void;
