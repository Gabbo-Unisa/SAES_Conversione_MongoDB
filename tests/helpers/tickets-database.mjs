import { applyMongoSchema } from '../../services/tickets/dist/mongo-schema.js';
import { mongoDatabase } from './mongo-database.mjs';

/** Database temporaneo con lo schema di Ticket. */
export const ticketsDatabase = () => mongoDatabase('tickets', applyMongoSchema);
