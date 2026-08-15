/**
 * Status-sidebar plugin, browser half: registers the `status` dictionaries
 * and contributes the StatusSidebar panel into the `details` list seat (the
 * right sidebar), where it stacks above the shipped tool-details panel. The
 * panel reads the session snapshot and projections through the framework
 * standard kit and reaches the host through the injected `/status` probe.
 * @module @deepseek-ai/dsh-client-ui-status-sidebar/client
 */

import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type { ConnectionHandle } from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { StatusSidebar } from './StatusSidebar.tsx'
import { StatusProbe } from './probe.ts'
import { en, NS, zh, type StatusKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Right-sidebar status panel copy. */
    'status': StatusKey
  }
}

export type { StatusSidebarProps } from './StatusSidebar.tsx'
export { StatusProbe } from './probe.ts'
export { NS, en, zh } from './locales.ts'
export type { StatusKey } from './locales.ts'

/** Required services for locale registration and the details-slot contribution. */
export const inject = ['sessions', 'slots', 'locale', 'connection']

/**
 * Client plugin body: register the dictionaries and the status panel.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-status-sidebar: dictionaries')
  ctx.slots.inject(
    'details',
    () => {
      const connection = ctx.get('connection') as unknown as ConnectionHandle
      const probe = new StatusProbe(connection)
      return ctx.slots.register({
        name: 'details',
        id: 'status',
        // Above the tool-details panel (the shipped entry declares no order).
        order: -1,
        locale: NS,
        inject: (): { probe: StatusProbe } => ({ probe }),
      }, StatusSidebar)
    },
  )
}
