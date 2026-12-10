import type { BetterAuthPlugin } from 'better-auth';
import { createAuthMiddleware } from 'better-auth/api';

/**
 * UC-ACC-02, flusso 4a: chi ha credenziali temporanee (gestori, addetti, primo amministratore)
 * deve scegliere una nuova password al primo accesso. Finché non lo fa, il suo token non ha ruoli
 * (vedi definePayload in auth.ts) e il BFF lascia passare solo il cambio della password.
 *
 * Dopo un cambio di password riuscito (/change-password), il segno «temporanea» sparisce.
 */
export function temporaryPassword(): BetterAuthPlugin {
  return {
    id: 'temporary-password',
    schema: {
      user: {
        fields: {
          mustChangePassword: {
            type: 'boolean',
            required: false,
            input: false,
            defaultValue: false,
          },
        },
      },
    },
    hooks: {
      after: [
        {
          matcher: (context) => context.path === '/change-password',
          handler: createAuthMiddleware(async (ctx) => {
            const returned: unknown = ctx.context.returned;
            if (!returned || returned instanceof Error) return;
            const userId = ctx.context.session?.user.id;
            if (userId)
              await ctx.context.internalAdapter.updateUser(userId, { mustChangePassword: false });
          }),
        },
      ],
    },
  };
}
