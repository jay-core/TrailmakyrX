export const normPath = (p: string) => (/^[A-Za-z]:[\\/]/.test(p) ? p[0].toUpperCase() + p.slice(1).replace(/\\/g, '/') : p);
export const under = (root: string, file: string) => !!root && file.startsWith(root) && (file.length === root.length || /[\\/]$/.test(root) || file[root.length] === '/' || file[root.length] === '\\');
