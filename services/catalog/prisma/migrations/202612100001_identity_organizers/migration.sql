-- Passo 2b: organizzatori e addetti nascono in Identity (UC-ADM-01, UC-STF-01) e arrivano qui
-- con i messaggi organizzatore.* e addetto.*. La versione serve a ignorare i messaggi vecchi
-- arrivati in ritardo; "active" segue la disattivazione e la riattivazione degli addetti.
ALTER TABLE "Organization" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Membership"
  ADD COLUMN "givenName" VARCHAR(100),
  ADD COLUMN "familyName" VARCHAR(100),
  ADD COLUMN "staffCode" VARCHAR(16),
  ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX "Membership_staffCode_key" ON "Membership"("staffCode");
