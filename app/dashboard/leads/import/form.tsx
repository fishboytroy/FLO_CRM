"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

const fields = [
  ["firstName", "First name"], ["lastName", "Last name"], ["email", "Email address"],
  ["addressLine1", "Street address"], ["addressLine2", "Unit or suite"], ["addressCity", "City"],
  ["addressState", "State (2 letters)"], ["addressPostalCode", "Mailing ZIP"]
] as const;
const button = "min-h-11 rounded-md border px-4 py-2 text-sm font-semibold";
type Result = { errors?: string[]; errorCount?: number; added?: number; skipped?: number; ready?: number; preview?: boolean };

export function ContactImportForm({ preview }: { preview: boolean }) {
  const [mode, setMode] = useState<"single" | "batch">("single");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setResult(undefined);
    try {
      const response = await fetch("/api/contacts/import", { method: "POST", body });
      const data: Result = await response.json();
      setResult(data);
      if (response.ok) form.reset();
    } catch {
      setResult({ errors: ["Couldn’t confirm the import. Check Contacts before trying again."] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {preview && <p className="rounded-md border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">Preview only. Use made-up contacts. No records are saved.</p>}
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Import type">
        {(["single", "batch"] as const).map((choice) => (
          <button key={choice} type="button" disabled={busy} aria-pressed={mode === choice}
            className={`${button} ${mode === choice ? "border-aqua-400/60 bg-aqua-400/15 text-aqua-100" : "border-white/15 text-slate-200"}`}
            onClick={() => { setMode(choice); setResult(undefined); }}>
            {choice === "single" ? "One contact" : "Upload spreadsheet"}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4">
        <input type="hidden" name="mode" value={mode} />
        <fieldset disabled={busy} className="min-w-0">
          {mode === "single" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map(([name, label]) => (
                <label key={name} className={`grid min-w-0 gap-1 text-sm text-slate-200 ${["email", "addressLine1", "addressLine2"].includes(name) ? "sm:col-span-2" : ""}`}>
                  {label}{name === "firstName" || name === "lastName" ? " (required)" : ""}
                  <input name={name} type={name === "email" ? "email" : "text"}
                    required={name === "firstName" || name === "lastName"}
                    maxLength={name === "addressState" ? 2 : name === "addressPostalCode" ? 10 : name === "email" ? 254 : name === "addressLine1" ? 250 : 100} />
                </label>
              ))}
            </div>
          ) : (
            <div className="space-y-3 text-sm text-slate-300">
              <p>Choose an Excel .xls or UTF-8 .csv file, up to 500 contacts and 1 MB. Use the same five column headings as the export, in the same order.</p>
              <p className="text-xs text-slate-400">EMAIL ADDRESS · FIRST NAME · LAST NAME · ADDRESS · STATE ZIP US</p>
              <label className="grid min-w-0 gap-1">Contact file
                <input required name="file" type="file" accept=".xls,.csv" className="w-full min-w-0 max-w-full" />
              </label>
            </div>
          )}
        </fieldset>
        <p className="text-sm text-slate-400">Duplicates are skipped. Existing contacts won’t be overwritten.</p>
        <button type="submit" disabled={busy} className={`${button} w-full border-transparent bg-aqua-400 text-obsidian-950 disabled:opacity-60 sm:w-auto`}>
          {busy ? "Checking…" : preview ? "Check sample" : mode === "single" ? "Add contact" : "Import contacts"}
        </button>
      </form>
      <div aria-live="polite">
        {result?.errors ? (
          <div className="rounded-md border border-red-400/30 p-3 text-sm text-red-200">
            <p className="font-semibold">Import needs attention.</p>
            <ul className="ml-4 list-disc">{result.errors.map((error) => <li key={error}>{error}</li>)}</ul>
            {result.errorCount && result.errorCount > result.errors.length ? <p>{result.errorCount} rows need attention in total.</p> : null}
          </div>
        ) : result && (
          <div className="rounded-md border border-aqua-400/30 p-3 text-sm text-aqua-100">
            <p>{result.preview ? `${result.ready} ready to import. Preview only; nothing was saved.` : `${result.added} added.`} {result.skipped ?? 0} duplicates skipped.</p>
            <Link href="/dashboard/leads" className="mt-1 inline-block font-semibold underline">Back to Contacts</Link>
          </div>
        )}
      </div>
    </div>
  );
}
