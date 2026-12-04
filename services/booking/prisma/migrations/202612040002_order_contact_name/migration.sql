-- UC-REP-01: l'organizzatore vede nome, cognome ed email di chi ha comprato. Nome e cognome
-- arrivano dall'account del cliente e sono cifrati come l'email. Gli ordini già esistenti
-- restano senza nome.
ALTER TABLE "Order" ADD COLUMN "contactFirstName" BYTEA;
ALTER TABLE "Order" ADD COLUMN "contactLastName" BYTEA;
