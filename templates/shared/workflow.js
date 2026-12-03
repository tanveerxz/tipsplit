import { api, el, hideSlip, showSlip } from './kit.js';

// Only a reference and action version survive a live reload, never an approval or payer link.
export function workflow({ slip, say, live, scope, render, onLock = () => {} }) {
  const storageKey = 'alfrd:pending:' + scope;
  let pending = null;
  let generation = 0;
  let busy = false;
  let storageFailed = false;
  if (live) {
    try {
      pending = JSON.parse(localStorage.getItem(storageKey) || 'null');
    } catch {
      storageFailed = true;
      say('error', 'Cannot recover the operation reference. Live execution is disabled.');
    }
  }
  const locked = () => busy || !!pending || storageFailed;
  function sync() {
    onLock(locked());
    refreshRecovery();
  }
  function invalidate() {
    generation++;
    hideSlip(slip);
  }
  function save(value) {
    if (live) {
      if (value) localStorage.setItem(storageKey, JSON.stringify(value));
      else localStorage.removeItem(storageKey);
    }
    pending = value;
  }
  function settled(view, original, direct) {
    if (view.status !== 'accepted' || !view.providerId) return false;
    if (!original.action || direct) return true;
    const d = view.detail || {};
    if (original.action === 'activate') return d.scheduleStatus === 'active';
    if (original.action === 'cancel') return d.scheduleStatus === 'canceled';
    // A status response cannot always attribute a collection to this action.
    // If the original reviewed version cannot be distinguished, stay locked.
    return d.lastAction === 'collect' && d.updatedAt !== original.version
      && d.nextDueAt !== original.nextDueAt;
  }
  async function check(kind, reference) {
    if (busy) return;
    const original = pending || { kind, reference };
    if (!original.reference || !original.kind) return;
    invalidate();
    busy = true;
    sync();
    try {
      const path = { payout: 'payouts', invoice: 'invoices', subscription: 'subscriptions' }[original.kind];
      const view = await api('/api/' + path + '/' + encodeURIComponent(original.reference));
      render(view, false);
      if (pending && settled(view, original, false)) save(null);
      else if (!pending && ['unknown', 'submitted', 'planned'].includes(view.status)) save(original);
      if (pending) say('error', 'Outcome is not established. Keep checking the original reference.');
      else say('ok', 'Original operation status retrieved.');
    } catch (e) {
      say('error', e.message, { ...e, outcomeUnknown: !!pending });
    } finally {
      busy = false;
      sync();
    }
  }
  async function preview(path, input, describe, label) {
    if (locked()) return;
    invalidate();
    const ticket = generation;
    say();
    try {
      const { preview: p, token } = await api(path, input);
      if (ticket !== generation || locked()) return;
      const original = {
        kind: p.kind === 'action' ? 'subscription' : p.kind,
        reference: p.reference,
        ...(p.kind === 'action' ? { action: p.action, version: p.updatedAt, nextDueAt: p.nextDueAt } : {}),
      };
      if (p.repeat) {
        if (['unknown', 'submitted', 'planned'].includes(p.repeat)) {
          save(original);
          sync();
        }
        showSlip(slip, {
          title: 'Original operation already exists',
          rows: describe(p),
          notes: [...(p.notes || []), 'Do not approve this operation again. Check its original reference.'],
        });
        slip.append(el('button', {
          type: 'button', onclick: () => check(original.kind, original.reference),
        }, 'Check original operation'));
        return;
      }
      showSlip(slip, {
        rows: describe(p),
        notes: p.notes,
        token,
        approveLabel: label,
        onApprove: async (approved) => {
          if (ticket !== generation || locked()) return;
          invalidate();
          busy = true;
          sync();
          try {
            // Persist the reference before submitting, so an interrupted request is recoverable.
            save(original);
            const view = await api('/api/ops/execute', { token: approved });
            render(view, true);
            if (settled(view, original, true)) save(null);
            say(view.status === 'accepted' ? 'ok' : 'error',
              view.repeated ? 'Existing operation returned. Nothing created again.' :
              view.status === 'accepted' ? 'Provider accepted the operation. Check its status.' :
              'Outcome is not established. Check the original reference.',
              { outcomeUnknown: !!pending });
          } catch (e) {
            say('error', e.message, { ...e, outcomeUnknown: !!pending });
          } finally {
            busy = false;
            sync();
          }
        },
      });
    } catch (e) {
      if (ticket === generation) say('error', e.message, e);
    }
  }
  const recovery = el('section', { class: 'recovery', hidden: '' });
  function refreshRecovery() {
    recovery.hidden = !pending;
    recovery.replaceChildren();
    if (pending) recovery.append(
      el('strong', {}, 'Original operation: ' + pending.reference),
      el('p', {}, 'Do not replace this operation while its outcome is unknown.'),
      el('button', { type: 'button', onclick: () => check() }, 'Check original operation'),
    );
  }
  const observer = () => { refreshRecovery(); sync(); };
  // Update recovery after every asynchronous operation or approval.
  return {
    invalidate,
    locked,
    recovery,
    preview: async (...args) => { await preview(...args); observer(); },
    check: async (...args) => { await check(...args); observer(); },
    refresh: observer,
    // Called by each app after creating its controls.
    get pending() { return pending; },
  };
}

export function decimalUnits(value) {
  if (typeof value !== 'string' || !/^\d{1,9}(\.\d{1,6})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0'));
}

export function decimalAmount(units) {
  return String(units / 1000000n) + '.' + String(units % 1000000n).padStart(6, '0');
}
