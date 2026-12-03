import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * Git tar member names are UTF8; Windows bsdtar otherwise uses the local code page. The Windows copy is called by
 * full path: under Git Bash the PATH yields GNU tar, which rejects `--options`.
 */
export function extractReleaseArchive(archive: string, directory: string): void {
  execFileSync(
    process.platform === 'win32'
      ? path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe')
      : 'tar',
    [
      ...(process.platform === 'win32' ? ['--options', 'hdrcharset=UTF-8'] : []),
      '-xf',
      archive,
      '-C',
      directory,
    ],
    { windowsHide: true },
  );
}
