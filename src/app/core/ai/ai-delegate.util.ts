export function resolveDelegate(modelUrl: string, win: Window | null): 'GPU' | 'CPU' | undefined {
  const hasWebGpu = win?.navigator && 'gpu' in win.navigator;
  if (hasWebGpu) {
    return 'GPU';
  }
  if (modelUrl.endsWith('.litertlm')) {
    return undefined;
  }
  return 'CPU';
}
