import { createContext, useContext, useEffect, useRef, type ReactNode } from "react"

import type { SessionResponse } from "@hivorr/api-client"
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

import { sessionStateFrom, type SessionState } from "./session-state"

export const SESSION_QUERY_KEY = ["session"] as const

/**
 * Remove every cached non-session query when the authenticated identity
 * changes or signs out. Prevents one account's cached financial, payout,
 * profile or logistics data from rendering after another account signs in on
 * the same browser/tab. The session query itself is preserved.
 */
export function clearSessionScopedQueries(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] !== SESSION_QUERY_KEY[0],
  })
}

export interface SessionClient {
  readonly session: () => Promise<SessionResponse>
}

/** The single session query definition. Nothing persists or re-seeds it. */
export function sessionQueryOptions(client: SessionClient) {
  return {
    queryKey: SESSION_QUERY_KEY,
    queryFn: () => client.session(),
    retry: false,
  } as const
}

export interface SessionContextValue extends SessionState {
  /** Re-read the session after a sign-in, sign-out or activation change. */
  readonly refresh: () => void
}

const SessionContext = createContext<SessionContextValue | null>(null)

/**
 * Reads `GET /v1/session` through TanStack Query and exposes it as presentation
 * state. The query is not persisted: a reload re-reads it, and no capability is
 * ever treated as authority.
 */
export function SessionProvider({
  client,
  children,
}: {
  readonly client: SessionClient
  readonly children: ReactNode
}) {
  const query = useQuery(sessionQueryOptions(client))
  const state = sessionStateFrom(query)
  const queryClient = useQueryClient()
  const identity = state.status === "authenticated" ? (state.session?.accountId ?? null) : null
  const previousAuthenticated = useRef<string | null>(null)

  useEffect(() => {
    const previous = previousAuthenticated.current
    if (identity !== null) {
      if (previous !== null && previous !== identity) {
        clearSessionScopedQueries(queryClient)
      }
      previousAuthenticated.current = identity
      return
    }
    if (previous !== null) {
      clearSessionScopedQueries(queryClient)
      previousAuthenticated.current = null
    }
  }, [identity, queryClient])

  return (
    <SessionContext.Provider
      value={{
        ...state,
        refresh: () => {
          void query.refetch()
        },
      }}
    >
      {children}
    </SessionContext.Provider>
  )
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext)
  if (!value) {
    throw new Error("useSession must be used inside SessionProvider")
  }
  return value
}
