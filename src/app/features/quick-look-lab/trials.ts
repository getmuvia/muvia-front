export const usdTrials = [
  { path: 'library', title: 'arLab.library', hint: 'arLab.libraryHint' },
  { path: 'anchors', title: 'arLab.anchors', hint: 'arLab.anchorsHint' },
  { path: 'positions', title: 'arLab.positions', hint: 'arLab.positionsHint' },
  { path: 'tap', title: 'arLab.tap', hint: 'arLab.tapHint' },
  { path: 'config', title: 'arLab.config', hint: 'arLab.configHint' },
  { path: 'layout', title: 'arLab.layout', hint: 'arLab.layoutHint' },
  { path: 'select', title: 'arLab.tapSelect', hint: 'arLab.selectHint' },
  { path: 'focus', title: 'arLab.focus', hint: 'arLab.focusHint' },
  { path: 'direct', title: 'arLab.direct', hint: 'arLab.directHint' },
  { path: 'components', title: 'arLab.components', hint: 'arLab.componentsHint' },
  { path: 'rings', title: 'arLab.rings', hint: 'arLab.ringsHint' },
] as const;

export const appClipTrial = {
  path: 'app-clip',
  title: 'arLab.appClip',
  hint: 'arLab.appClipHint',
} as const;

export const trials = [...usdTrials, appClipTrial] as const;

export type UsdTrial = typeof usdTrials[number];
export type Trial = typeof trials[number];
