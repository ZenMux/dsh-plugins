import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { checkSessionLog, SessionId, type SessionHeader } from '@deepseek-ai/dsh-session'
import { ArraySessionData, SessionDataService, type SessionDataCreateOptions } from '@deepseek-ai/dsh-session-data'

/** Keep command lifecycle events in a real DSH session without a persistence backend. */
export class CommandSessionData extends SessionDataService {
  protected override async createData(header: SessionHeader, options: SessionDataCreateOptions) {
    const log = checkSessionLog(header.id, header, options.seed, options.inheritedEventCount, 'snapshot')
    return new ArraySessionData(log, this)
  }

  override async open(id: SessionId): Promise<never> {
    throw new Error(`Command tests cannot reopen session ${id}`)
  }
}

/** A human command must never dispatch a model turn. */
function unexpectedTurn(): never {
  throw new Error('Unexpected agent turn during a human command')
}

export async function registerCommandAgent(ctx: Context, id: string): Promise<Agent> {
  const data = await ctx.sessionData.create(SessionId(id))
  ctx.effect(() => () => data.close(), 'test.command-session-data')
  const session = ctx.sessions.prepare(data, { mode: 'create' })
  await data.flush()
  ctx.effect(() => ctx.sessions.enter(session), 'test.command-session')
  ctx.sessions.announce(session)

  const agent: Agent = {
    id: session.id,
    options: {},
    session,
    model: { current: () => undefined, select: unexpectedTurn },
    inbox: {
      nextTurn: [], nextStep: [],
      clear: unexpectedTurn, append: unexpectedTurn, prepend: unexpectedTurn,
      replace: unexpectedTurn, remove: unexpectedTurn, splice: unexpectedTurn,
    },
    ctx,
    status: 'idle',
    send: unexpectedTurn,
    followup: unexpectedTurn,
    steer: unexpectedTurn,
    inject: unexpectedTurn,
    cancel: () => {},
    runMaintenance: task => task(new AbortController().signal),
    whenIdle: () => Promise.resolve(),
  }
  await ctx.agents.register(agent)
  return agent
}
