import { execFileSync } from 'node:child_process';
// Ticket è su MongoDB dal passo 4a: le sue raccolte le prepara scripts/mongo-setup.mjs.
for (const service of ['catalog', 'booking', 'payments']) {
  execFileSync(
    process.execPath,
    [
      'node_modules/prisma/build/index.js',
      'migrate',
      'deploy',
      `--config=services/${service}/prisma.config.ts`,
    ],
    { stdio: 'inherit', windowsHide: true },
  );
}
