-- Le sale a settori arrivano a 20.000 posti: prima il massimo era 1.000.
ALTER TABLE "PublicEvent" DROP CONSTRAINT "PublicEvent_capacity_check";
ALTER TABLE "PublicEvent" ADD CONSTRAINT "PublicEvent_capacity_check" CHECK ("capacity" BETWEEN 1 AND 20000);
