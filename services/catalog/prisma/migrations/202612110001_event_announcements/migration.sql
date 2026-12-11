-- Passo 4a: il catalogo annuncia gli eventi agli altri servizi con i messaggi evento.creato,
-- evento.modificato ed evento.pubblicato (Ticket li usa per lo staff e per gli ingressi).
-- announcedVersion è la versione dell'ultimo messaggio inviato: 0 vuol dire mai annunciato.
ALTER TABLE "EventDraft" ADD COLUMN "announcedVersion" INTEGER NOT NULL DEFAULT 0;
