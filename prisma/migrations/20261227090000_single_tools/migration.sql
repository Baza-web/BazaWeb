-- A business can have only some tools (src/lib/tools.ts). Empty = the whole system, so nothing changes for anyone here today.
ALTER TABLE "Business" ADD COLUMN     "tools" TEXT[] DEFAULT ARRAY[]::TEXT[];
