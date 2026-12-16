import type { Db } from 'mongodb';
import {
  DEFAULT_PAGE_ACCENT_COLOR,
  DEFAULT_PAGE_PRIMARY_COLOR,
  DEFAULT_TICKET_COLOR,
  organizerPageInputSchema,
  ticketTemplateInputSchema,
  type OrganizerPageInput,
  type TicketTemplateInput,
} from '@eventflow/event-contracts';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';
import { requireManager } from '../access';
import { collections } from '../collections';
import type { OrganizerImages } from './images';

const defaultPage: OrganizerPageInput = {
  displayName: null,
  description: null,
  primaryColor: DEFAULT_PAGE_PRIMARY_COLOR,
  accentColor: DEFAULT_PAGE_ACCENT_COLOR,
  contactEmail: null,
  contactPhone: null,
  website: null,
  logoId: null,
  headerId: null,
};
const defaultTemplate: TicketTemplateInput = {
  logoId: null,
  color: DEFAULT_TICKET_COLOR,
  text: null,
};

/**
 * Pagina pubblica dell'organizzatore e modello dei biglietti (UC-EVT-06). Chi gestisce vede e
 * cambia solo i propri; la pagina e il modello si leggono senza accesso. Senza impostazioni
 * salvate valgono i colori del sito.
 */
export class OrganizerPages {
  constructor(
    private readonly db: Db,
    private readonly images: OrganizerImages,
  ) {}

  async own(actor: UserIdentity, organizerId: string) {
    requireManager(actor, organizerId);
    const { organizerPages } = collections(this.db);
    const saved = await organizerPages.findOne({ _id: organizerId });
    return {
      organizerName: await this.name(organizerId),
      ...(saved ? this.fields(saved) : defaultPage),
      updatedAt: saved ? saved.updatedAt.toISOString() : null,
    };
  }

  async save(actor: UserIdentity, organizerId: string, input: unknown) {
    requireManager(actor, organizerId);
    const page = parseInput(organizerPageInputSchema, input);
    await this.images.assertUsable(organizerId, 'logoId', page.logoId, 'LOGO');
    await this.images.assertUsable(organizerId, 'headerId', page.headerId, 'HEADER');
    await collections(this.db).organizerPages.replaceOne(
      { _id: organizerId },
      { ...page, updatedAt: new Date() },
      { upsert: true },
    );
    await this.images.removeUnused(organizerId);
    return this.own(actor, organizerId);
  }

  /** La pagina come la vede il pubblico (UC-CAT-01, 6d). */
  async publicPage(organizerId: string) {
    const name = await this.name(organizerId);
    const saved = await collections(this.db).organizerPages.findOne({ _id: organizerId });
    const page = saved ? this.fields(saved) : defaultPage;
    return { organizerId, name: page.displayName ?? name, ...page };
  }

  async ownTemplate(actor: UserIdentity, organizerId: string) {
    requireManager(actor, organizerId);
    return this.template(organizerId);
  }

  async saveTemplate(actor: UserIdentity, organizerId: string, input: unknown) {
    requireManager(actor, organizerId);
    const template = parseInput(ticketTemplateInputSchema, input);
    await this.images.assertUsable(organizerId, 'logoId', template.logoId, 'TICKET_LOGO');
    await collections(this.db).ticketTemplates.replaceOne(
      { _id: organizerId },
      { ...template, updatedAt: new Date() },
      { upsert: true },
    );
    await this.images.removeUnused(organizerId);
    return this.template(organizerId);
  }

  /** Il modello che il sito applica alla versione stampabile (UC-ACQ-05). */
  async publicTemplate(organizerId: string) {
    await this.name(organizerId);
    return this.template(organizerId);
  }

  private async template(organizerId: string) {
    const saved = await collections(this.db).ticketTemplates.findOne({ _id: organizerId });
    const { logoId, color, text } = saved ?? defaultTemplate;
    return { logoId, color, text, updatedAt: saved ? saved.updatedAt.toISOString() : null };
  }

  private fields(saved: OrganizerPageInput): OrganizerPageInput {
    const { displayName, description, primaryColor, accentColor } = saved;
    const { contactEmail, contactPhone, website, logoId, headerId } = saved;
    return {
      displayName,
      description,
      primaryColor,
      accentColor,
      contactEmail,
      contactPhone,
      website,
      logoId,
      headerId,
    };
  }

  /** Il nome registrato in Identity; se l'organizzatore non esiste la risposta è «non trovato». */
  private async name(organizerId: string) {
    const organizer = await collections(this.db).organizers.findOne({ _id: organizerId });
    if (!organizer) throw new ApiError(404, 'NOT_FOUND', 'Organizzatore non trovato.');
    return organizer.name;
  }
}
