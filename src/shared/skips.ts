export const SKIPPED_DIRS = ['build', 'out', 'cmake-build-*', '.git', 'node_modules', 'third_party', 'external', 'vendor'];
export const LIST_SKIP = new RegExp(`^(${SKIPPED_DIRS.map((d) => d.replace(/[.]/g, '\\.').replace(/\*/g, '.*')).join('|')})$`, 'i');
export const SCAN_SKIP = /^(\.|node_modules$|__pycache__$|language_packs$|third[_-]?party$|vendor$)/i;
export const TARGET_SKIP = /^(\.|node_modules$|build$|out$|cmake-build-)/i;
export const WATCH_IGNORE = /(^|[\\/])(\.git|node_modules|\.cache|CMakeFiles|build|out|cmake-build-[^\\/]*)([\\/]|$)|\.(o|obj|d|su|tmp)$|\.trailmakyrx-/;
export const WATCH_SKIP = /^(\.git|node_modules|\.cache|build|out|cmake-build-.*)$/;
export const NOT_PROJECT = /[\\/](build|third_party|external)[\\/]/;
