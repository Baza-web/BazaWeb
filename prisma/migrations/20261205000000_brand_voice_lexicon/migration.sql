-- Add optional voice-lexicon fields to Brand (Creative Hub AI content-assist)
ALTER TABLE "Brand" ADD COLUMN "voiceLexicon" TEXT;
ALTER TABLE "Brand" ADD COLUMN "voiceBannedWords" TEXT;
