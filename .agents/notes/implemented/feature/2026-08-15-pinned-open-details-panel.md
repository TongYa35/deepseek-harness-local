# Agent Note: Pinned-open right details panel

Status: implemented

English | [中文](2026-08-15-pinned-open-details-panel.zh.md)

## Problem

The three-column web frame's right `details` column — the status panel (`ui-status-sidebar`) stacked above the tool-details panel — could be closed through four independent paths: the tool-details header's close button, the layout store's `closeDetails` action (also reachable through `ctx.layout.closeDetails()` from any plugin), the `AppFrame` effect that closed the panel on a session switch, and the column solver's step-3 auto-close when the center column was starved. The user wanted the right panel permanently visible: always open, no close affordance, no drag-to-collapse.

## Decision

The details column is pinned open. Enforcement sits at the single authoritative write point, the layout store: `closeDetails` in `stores.ts` is an intentional no-op, so the panel can never be closed even if another plugin calls the public `ctx.layout.closeDetails()` face. Every other path is removed or made incapable of closing:

- `columns.ts` step 3 no longer auto-closes details: the panel holds its minimum width and the center column absorbs the remaining deficit, exactly like the sidebar already did. A zero details preference (only the no-current-session case, where the strict `details` slot renders nothing) still resolves to zero width.
- `AppFrame` no longer closes the panel when the current session changes; the derived zero width remains only while no non-blank session is current.
- The tool-details `DetailsPanel` drops its header close button, together with the `details.close` locale keys and the `.close` CSS.
- The details drag handle remains as a pure resize grip: `setDetails` clamps into `[DETAILS_MIN, DETAILS_MAX]`, so dragging can widen or narrow the panel but never close it.

The layout service face and the `details` slot's injected `closeDetails` callback stay in the contracts (callable, inert) so the change does not ripple into cross-package wiring.

## Alternatives considered

**Keep `closeDetails` functional and only remove the UI callers.** Rejected: the public layout service would still let any plugin close the panel, violating the "never closable" requirement; the store write is the one enforcement point that holds regardless of caller.

**Remove the drag handle entirely and fix the column width.** Rejected: resizing the panel is still useful, and the store clamp already guarantees dragging cannot close it, so the handle loses no safety.

**Remove `closeDetails` from the `details` slot contract and the layout service.** Rejected: it widens the blast radius (contract type, `apply.ts` inject face, and wiring tests) for no behavioral gain — the store no-op already guarantees the invariant while keeping cross-package call sites compiling.

## Consequences

Whenever a non-blank session is current, the right column renders at its preferred width (minimum 300px), across session switches and narrow viewports (where the sidebar auto-collapses but details holds). The panel can be resized by its edge handle but not closed. Unit tests pin the new solver, store, and frame behaviors: the concession chain holds details at its minimum, `closeDetails` is inert, dragging clamps at `DETAILS_MIN`, and session switches keep the panel open; the tool-details header is asserted to carry no close button.
