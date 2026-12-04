-- Settore del posto sul biglietto: fila e numero ricominciano in ogni settore.
ALTER TABLE "Ticket" ADD COLUMN "sectorName" VARCHAR(40) NOT NULL DEFAULT '';
