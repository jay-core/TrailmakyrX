export interface SettingJob { root: string; entry?: string; entryRel?: string; entryName?: string; flags: string[]; folder?: string; label: string; texts?: boolean }
export interface ChangeJob { root: string; entryRel: string; entryName: string; older: string; newer: string; olderLabel: string; newerLabel: string }
export interface JobStart<Id> { ok: boolean; message?: string; id?: Id }
export const isCommitId = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{7,40}$/i.test(s);
