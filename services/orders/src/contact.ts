import { Binary } from 'mongodb';
import type { SecretBox, UserIdentity } from '@eventflow/service-runtime';
import type { SealedContact } from './collections';

type Field = keyof SealedContact;

/**
 * Ogni dato del cliente si cifra con il suo contesto (ordine e campo): un valore cifrato non si può
 * spostare su un altro ordine o in un altro campo.
 */
const context = (orderId: string, field: Field) =>
  ({
    email: orderId,
    firstName: `${orderId}:first-name`,
    lastName: `${orderId}:last-name`,
  })[field];

export class ContactVault {
  constructor(private readonly box: SecretBox) {}

  seal(orderId: string, user: Pick<UserIdentity, 'email' | 'givenName' | 'familyName'>) {
    const seal = (value: string | null, field: Field) =>
      value ? new Binary(this.box.seal(value, context(orderId, field))) : null;
    return {
      email: seal(user.email, 'email'),
      firstName: seal(user.givenName, 'firstName'),
      lastName: seal(user.familyName, 'lastName'),
    };
  }

  open(orderId: string, contact: SealedContact) {
    const open = (field: Field) => {
      const value = contact[field];
      return value ? this.box.open(value.value(), context(orderId, field)) : null;
    };
    return { email: open('email'), firstName: open('firstName'), lastName: open('lastName') };
  }
}
