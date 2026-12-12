import { execFileSync } from 'node:child_process';
// Ticket ed Event sono su MongoDB (passi 4a e 4b): le raccolte le prepara scripts/mongo-setup.mjs.
for (const service of ['booking', 'payments']) {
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
