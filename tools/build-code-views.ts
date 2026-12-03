import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

interface Tab {
  label: string;
  file: string;
  start: string;
  highlight?: string[];
  maxLines?: number;
}
// Every code view on the site is cut from the real source by this manifest, so the pages
// cannot drift from the code. Run `npm run build:code` after changing a referenced file.
export const VIEWS: Record<string, Tab[]> = {
  quickstart: [
    {
      label: 'CLI',
      file: 'tools/cli/quickstart.ts',
      start: '^await run\\(',
      highlight: ['sendPayment', 'approved\\(execute\\)', 'balance\\('],
    },
    {
      label: 'Payment function',
      file: 'src/payments/transfers.ts',
      start: '^export async function sendPayment',
      highlight: ['operationKey', 'canExecute', 'demoAmount'],
    },
  ],
  approval: [
    {
      label: 'Preview',
      file: 'examples/stablecoin-ops-desk/operations.ts',
      start: "^    if \\(kind === 'transfer'\\)",
      highlight: ['review', 'approve\\('],
    },
    {
      label: 'Execute',
      file: 'examples/stablecoin-ops-desk/operations.ts',
      start: "^    if \\(approved.kind === 'transfer'\\)",
      highlight: ['begin\\(', 'review', 'sendPayment'],
    },
    {
      label: 'Policy',
      file: 'examples/stablecoin-ops-desk/policy.ts',
      start: '^export function review',
      highlight: ['notes.push'],
    },
  ],
  readiness: [
    {
      label: 'Readiness',
      file: 'examples/stablecoin-ops-desk/readiness.ts',
      start: '^export async function checkReadiness',
      highlight: ['listWallets', 'balance\\('],
    },
  ],
  payouts: [
    {
      label: 'Run a payout',
      file: 'examples/stablecoin-ops-desk/operations.ts',
      start: "^    if \\(approved.kind === 'payout'\\)",
      highlight: ['registerRecipient', 'preparePayout', 'executePayout'],
    },
    {
      label: 'executePayout',
      file: 'src/payments/payouts.ts',
      start: '^export async function executePayout',
      highlight: ['checkRecipient', 'operationKey', 'warningCount'],
    },
    {
      label: 'Recipient',
      file: 'src/payments/recipients.ts',
      start: '^export async function registerRecipient',
      highlight: ['operationKey'],
    },
  ],
  invoices: [
    {
      label: 'Create an invoice',
      file: 'src/payments/invoices.ts',
      start: '^export async function createInvoice',
      highlight: ['operationKey', 'expiresAt'],
    },
    {
      label: 'Keep the link private',
      file: 'examples/stablecoin-ops-desk/operations.ts',
      start: "^    if \\(approved.kind === 'invoice'\\)",
      highlight: ['paymentUrl'],
    },
  ],
  subscriptions: [
    {
      label: 'Create',
      file: 'src/payments/subscriptions.ts',
      start: '^export async function createSubscription',
      highlight: ['checkRecipient', 'operationKey'],
    },
    {
      label: 'Activate',
      file: 'src/payments/subscriptions.ts',
      start: '^export async function activateSubscription',
      highlight: ['updatedAt', 'expectedUpdatedAt'],
    },
    {
      label: 'Cancel',
      file: 'src/payments/subscriptions.ts',
      start: '^export async function cancelSubscription',
      highlight: ['tokenApproval'],
    },
  ],
  agentic: [
    {
      label: 'Launcher',
      file: 'integrations/pay-sh/agentic.ts',
      start: '^export function createAgenticCommand',
      highlight: ['inputIsTTY', "'--sandbox'", 'PAY_'],
    },
  ],
};

export interface Excerpt {
  label: string;
  file: string;
  firstLine: number;
  code: string;
  highlight: number[];
}

export function cut(source: string, tab: Tab): Omit<Excerpt, 'label' | 'file'> {
  const lines = source.replace(/^﻿/, '').split(/\r?\n/);
  const first = lines.findIndex((line) => new RegExp(tab.start).test(line));
  if (first < 0) throw new Error(`${tab.file}: no line matches ${tab.start}`);
  const indent = /^ */.exec(lines[first] ?? '')?.[0] ?? '';
  let last = lines.findIndex(
    (line, i) => i > first && (line === `${indent}}` || line === `${indent}});`),
  );
  if (last < 0) last = Math.min(lines.length - 1, first + 40);
  if (tab.maxLines) last = Math.min(last, first + tab.maxLines - 1);
  const block = lines.slice(first, last + 1);
  const common = Math.min(
    ...block.filter((l) => l.trim()).map((l) => /^ */.exec(l)?.[0].length ?? 0),
  );
  const code = block.map((l) => l.slice(common)).join('\n');
  const highlight = block.flatMap((line, i) =>
    (tab.highlight ?? []).some((p) => new RegExp(p).test(line)) ? [i + 1] : [],
  );
  return { firstLine: first + 1, code, highlight };
}

export async function buildExcerpts(root = new URL('../', import.meta.url)) {
  const out: Record<string, Excerpt[]> = {};
  for (const [id, tabs] of Object.entries(VIEWS))
    out[id] = await Promise.all(
      tabs.map(async (tab) => ({
        label: tab.label,
        file: tab.file,
        ...cut(await readFile(new URL(tab.file, root), 'utf8'), tab),
      })),
    );
  return `${JSON.stringify(out, null, 2)}\n`;
}

const OUTPUT = new URL(
  '../examples/stablecoin-ops-desk/public/code/excerpts.json',
  import.meta.url,
);
// The copyable template cannot import from the example, so its helper file is a verbatim copy.
export const KIT_SOURCE = new URL('../examples/stablecoin-ops-desk/public/lib.js', import.meta.url);
export const KIT_COPY = new URL('../templates/stablecoin-frontend/kit.js', import.meta.url);

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await mkdir(dirname(fileURLToPath(OUTPUT)), { recursive: true });
  await writeFile(OUTPUT, await buildExcerpts());
  await writeFile(KIT_COPY, await readFile(KIT_SOURCE));
  console.log('Wrote', fileURLToPath(OUTPUT), 'and', fileURLToPath(KIT_COPY));
}
