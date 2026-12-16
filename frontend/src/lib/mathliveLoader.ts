import type { ProgressCallback } from '../kernel/types.ts';

let mathliveLoadedPromise: Promise<void> | null = null;

export async function loadMathLive(onProgress?: ProgressCallback): Promise<void> {
  if (mathliveLoadedPromise) {
    onProgress?.(100, '公式编辑器就绪');
    return mathliveLoadedPromise;
  }

  mathliveLoadedPromise = (async () => {
    onProgress?.(18, '正在加载 MathLive 编辑器...');
    const mod = await import('mathlive');
    onProgress?.(78, '正在配置数学字体与键盘...');

    const MathfieldCtor = mod.MathfieldElement;
    if (MathfieldCtor && typeof window !== 'undefined') {
      const fontsUrl = new URL('./mathlive/fonts', document.baseURI).href;
      const soundsUrl = new URL('./mathlive/sounds', document.baseURI).href;
      MathfieldCtor.fontsDirectory = fontsUrl;
      MathfieldCtor.soundsDirectory = soundsUrl;
    }

    onProgress?.(100, '公式编辑器就绪');
  })().catch((err) => {
    mathliveLoadedPromise = null;
    throw err;
  });

  return mathliveLoadedPromise;
}
