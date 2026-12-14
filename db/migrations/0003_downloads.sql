-- CurseForge's download count, read with the other facts of a build.
ALTER TABLE builds ADD COLUMN downloads INTEGER NOT NULL DEFAULT 0;
