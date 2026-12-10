import { useState } from 'react';
import { Button, Dialog } from '@eventflow/ui';

export type IssuedCredentials = {
  /** Per chi sono: «il gestore di …» o «Mario Rossi». */
  person: string;
  email: string;
  temporaryPassword: string;
  staffCode?: string;
};

/**
 * Credenziali temporanee appena create (UC-ADM-01 passo 7, UC-STF-01 passo 7). Si vedono solo qui:
 * Identity non le salva in chiaro e non le mostra più. Al primo accesso vanno cambiate.
 */
export function CredentialsDialog({
  credentials,
  onClose,
}: {
  credentials: IssuedCredentials | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const text = credentials
    ? [
        credentials.staffCode ? `Codice addetto: ${credentials.staffCode}` : null,
        `Email: ${credentials.email}`,
        `Password temporanea: ${credentials.temporaryPassword}`,
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  return (
    <Dialog
      open={credentials !== null}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false);
          onClose();
        }
      }}
      title="Credenziali temporanee"
      description={`Comunicale a ${credentials?.person ?? ''}. Le vedi solo adesso: al primo accesso dovrà scegliere una nuova password.`}
    >
      {credentials && (
        <dl className="credentials">
          {credentials.staffCode && (
            <>
              <dt>Codice addetto</dt>
              <dd>
                <code>{credentials.staffCode}</code>
              </dd>
            </>
          )}
          <dt>Email</dt>
          <dd>
            <code>{credentials.email}</code>
          </dd>
          <dt>Password temporanea</dt>
          <dd>
            <code>{credentials.temporaryPassword}</code>
          </dd>
        </dl>
      )}
      <Button
        variant="secondary"
        onClick={() =>
          void navigator.clipboard
            ?.writeText(text)
            .then(() => setCopied(true))
            .catch(() => setCopied(false))
        }
      >
        {copied ? 'Copiate' : 'Copia le credenziali'}
      </Button>
    </Dialog>
  );
}
