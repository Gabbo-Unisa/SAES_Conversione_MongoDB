import { Inject, Module, type DynamicModule, type Type } from '@nestjs/common';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import { HealthModule, probeIdentity, Readiness, TokenVerifier } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import { PlatformEvents } from './admin/platform-events';
import { PlatformEventsController } from './admin/platform-events.controller';
import { PublicCatalog } from './catalog/public-catalog';
import { PublicCatalogController } from './catalog/public-catalog.controller';
import { AdminCategoryController, CategoryController } from './categories/category.controller';
import { CategoryService } from './categories/category.service';
import type { EventsConfig } from './config';
import { CoverController, PublicCoverController } from './covers/cover.controller';
import { CoverService } from './covers/cover.service';
import { CoverStorage } from './covers/storage';
import { AlertOutcomes } from './events/alert-outcomes';
import { DraftController } from './events/draft.controller';
import { DraftService } from './events/draft.service';
import { EventMessages } from './messages';
import { OrganizerController } from './organizers/organizer.controller';
import {
  OrganizerPageController,
  PublicOrganizerPageController,
} from './organizer-page/organizer-page.controller';
import { OrganizerImages } from './organizer-page/images';
import { OrganizerPages } from './organizer-page/pages';
import { Organizers } from './organizers/organizers';
import { SaleConfirmations } from './publication/confirmations';
import { PublicationController } from './publication/publication.controller';
import { PublicationService } from './publication/publication.service';
import { StaleChanges } from './publication/stale-changes';
import { UserGuard } from './user.guard';
import { eventsBrokerReadiness, eventsWorkerProviders } from './worker-providers';

/** Un servizio che usa solo il database e il suo client (per le transazioni). */
const withDatabase = <T>(service: Type<T> & (new (db: Db, client: MongoClient) => T)) => ({
  provide: service,
  inject: [MONGO_DATABASE, MONGO_CLIENT],
  useFactory: (db: Db, client: MongoClient) => new service(db, client),
});

/**
 * Servizio Event (passo 4b, su MongoDB): eventi con luoghi e mappe, categorie di evento, catalogo
 * pubblico e ricerca dell'amministratore.
 */
@Module({})
export class AppModule {
  static configure(config: EventsConfig): DynamicModule {
    class EventsReadiness {
      constructor(@Inject(Readiness) readiness: Readiness, @Inject(MONGO_DATABASE) db: Db) {
        readiness.register('mongodb', () => pingMongo(db));
        readiness.register('identity', () => probeIdentity(config.IDENTITY_ISSUER));
      }
    }
    return {
      module: AppModule,
      imports: [
        HealthModule.forService('events'),
        MongoModule.forService({ url: config.EVENTS_MONGODB_URL, appName: 'events' }),
      ],
      controllers:
        config.EVENTFLOW_WORKLOAD === 'worker'
          ? []
          : [
              OrganizerController,
              OrganizerPageController,
              PublicOrganizerPageController,
              DraftController,
              CoverController,
              PublicCoverController,
              PublicationController,
              CategoryController,
              AdminCategoryController,
              PlatformEventsController,
              PublicCatalogController,
            ],
      providers: [
        EventsReadiness,
        UserGuard,
        {
          provide: TokenVerifier,
          useFactory: () => new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-events'),
        },
        withDatabase(Organizers),
        withDatabase(CategoryService),
        withDatabase(PublicationService),
        withDatabase(SaleConfirmations),
        withDatabase(AlertOutcomes),
        {
          provide: StaleChanges,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) =>
            new StaleChanges(db, client, config.EVENTFLOW_WORKLOAD !== 'http'),
        },
        {
          provide: DraftService,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) =>
            new DraftService(db, client, config.MAXIMUM_PRICE_MINOR),
        },
        { provide: CoverStorage, useFactory: () => new CoverStorage(config) },
        {
          provide: CoverService,
          inject: [MONGO_DATABASE, MONGO_CLIENT, CoverStorage],
          useFactory: (db: Db, client: MongoClient, storage: CoverStorage) =>
            new CoverService(db, client, storage),
        },
        {
          provide: OrganizerImages,
          inject: [MONGO_DATABASE, CoverStorage],
          useFactory: (db: Db, storage: CoverStorage) => new OrganizerImages(db, storage),
        },
        {
          provide: OrganizerPages,
          inject: [MONGO_DATABASE, OrganizerImages],
          useFactory: (db: Db, images: OrganizerImages) => new OrganizerPages(db, images),
        },
        {
          provide: PublicCatalog,
          inject: [MONGO_DATABASE],
          useFactory: (db: Db) => new PublicCatalog(db),
        },
        {
          provide: PlatformEvents,
          inject: [MONGO_DATABASE],
          useFactory: (db: Db) => new PlatformEvents(db),
        },
        {
          provide: EventMessages,
          inject: [Organizers, SaleConfirmations, AlertOutcomes],
          useFactory: (
            organizers: Organizers,
            confirmations: SaleConfirmations,
            alerts: AlertOutcomes,
          ) => new EventMessages(organizers, confirmations, alerts),
        },
        ...(config.EVENTFLOW_WORKLOAD !== 'http' ? eventsWorkerProviders(config) : []),
        ...(config.EVENTFLOW_WORKLOAD === 'worker' ? [eventsBrokerReadiness] : []),
      ],
    };
  }
}
