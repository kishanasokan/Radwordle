/**
 * Checks the Anatomy files. It reads only: no upload, no database, no changes.
 *
 *   pnpm anatomy:check            as for an upload: every mark must be approved
 *   pnpm anatomy:check --drafts   also takes marks that nobody has approved yet
 */
import { run } from '../featured/cli';
import { openFiles } from './commands';
import { formatReport } from './report';

run(async () => {
  const { files } = openFiles(process.argv.includes('--drafts'));
  console.log(formatReport(files));
  if (files.problems.length > 0) process.exitCode = 1;
});
