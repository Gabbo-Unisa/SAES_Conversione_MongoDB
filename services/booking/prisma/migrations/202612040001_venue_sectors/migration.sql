-- Settori della sala: fila e numero ricominciano in ogni settore, quindi il posto è identificato
-- dal suo codice (per esempio "A-r3-s12") e non più dalla coppia fila e numero.
DROP INDEX "SeatInventory_saleId_row_number_key";
ALTER TABLE "SeatInventory" ADD COLUMN "sectorName" VARCHAR(40) NOT NULL DEFAULT '';
ALTER TABLE "OrderItem" ADD COLUMN "sectorName" VARCHAR(40) NOT NULL DEFAULT '';
