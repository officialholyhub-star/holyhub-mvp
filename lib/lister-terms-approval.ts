// Set only after approval of the immutable published bytes and version.
const approved: { version: string; sha256: string; path: string } | null = null;

export function approvedListerTerms(version: string, hash: string, path?: string) {
  return Boolean(approved && approved.version === version && approved.sha256 === hash
    && (path === undefined || approved.path === path));
}
