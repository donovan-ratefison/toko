// Data tab of the settings page: export and import (design 3.3), and the daily backups of the desktop.
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { DatabaseBackup, Download, FileText, FileUp, Loader2, Upload } from "lucide-react";
import { errorText } from "@/app/context";
import { useAppStore } from "@/app/store";
import { backUpNow, backupError, backupsAvailable, backupStatus, type BackupStatus } from "@/platform/backup";
import { Button } from "@/ui/button";

interface TransferRowProps {
  label: string;
  buttonLabel: string;
  testId: string;
  icon: LucideIcon;
  run(): Promise<void>;
}

/** One row of the section: a label on the left, an outline button on the right. */
function TransferRow({ label, buttonLabel, testId, icon: Icon, run }: TransferRowProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm">{label}</span>
      <Button
        variant="outline"
        size="sm"
        data-testid={testId}
        onClick={() => {
          void run();
        }}
      >
        <Icon aria-hidden />
        {buttonLabel}
      </Button>
    </div>
  );
}

function BackupsSection() {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [error, setError] = useState<string | null>(backupError);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    let alive = true;
    backupStatus().then(
      (next) => {
        if (alive) setStatus(next);
      },
      (caught: unknown) => {
        if (alive) setError(errorText(caught));
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  async function backUp(): Promise<void> {
    setRunning(true);
    try {
      setStatus(await backUpNow());
      setError(null);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="flex flex-col gap-4" data-testid="settings-backups">
      <div>
        <h2 className="text-sm font-medium">Backups</h2>
        <p className="text-xs text-muted-foreground">
          Toko copies its database once a day and keeps the 7 most recent copies. To restore a copy, close Toko. In the
          folder of toko.db (above the backups folder), remove toko.db-wal and toko.db-shm, then replace toko.db with
          the copy, renamed to toko.db.
        </p>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm" data-testid="backup-latest">
          {status === null ? "Last copy: unknown" : `Last copy: ${status.latest ?? "none yet"}`}
        </span>
        <Button variant="outline" size="sm" data-testid="backup-now" disabled={running} onClick={() => void backUp()}>
          {running ? <Loader2 aria-hidden className="animate-spin" /> : <DatabaseBackup aria-hidden />}
          Back up now
        </Button>
      </div>
      {status !== null && (
        <code
          data-testid="backup-folder"
          className="break-all rounded-md border border-border bg-muted/40 px-3 py-1.5 font-mono text-xs select-all"
        >
          {status.folder}
        </code>
      )}
      {error !== null && (
        <p role="alert" data-testid="backup-error" className="text-xs text-destructive">
          Backup failed: {error}
        </p>
      )}
    </section>
  );
}

export function DataTab() {
  const exportAll = useAppStore((s) => s.exportAll);
  const exportBoardMarkdown = useAppStore((s) => s.exportBoardMarkdown);
  const importData = useAppStore((s) => s.importData);
  const importBoardCopy = useAppStore((s) => s.importBoardCopy);
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-sm font-medium">Export and import</h2>
          <p className="text-xs text-muted-foreground">
            Import adds cards and boards from a Toko export file. Existing items stay unchanged.
            A board file imports as an independent copy. Import data also reads a cards file: new cards go to the
            Inbox board.
          </p>
        </div>
        <TransferRow
          label="All data as JSON"
          buttonLabel="Export all data"
          testId="export-all"
          icon={Download}
          run={exportAll}
        />
        <TransferRow
          label="Current board as Markdown"
          buttonLabel="Export board"
          testId="export-board"
          icon={FileText}
          run={exportBoardMarkdown}
        />
        <TransferRow
          label="Toko export file"
          buttonLabel="Import data"
          testId="import-data"
          icon={Upload}
          run={importData}
        />
        <TransferRow
          label="Toko board file (independent copy)"
          buttonLabel="Import board"
          testId="import-board"
          icon={FileUp}
          run={importBoardCopy}
        />
      </section>
      {backupsAvailable && <BackupsSection />}
    </div>
  );
}
