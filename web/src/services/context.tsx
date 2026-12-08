import { createContext, useContext, type ReactNode } from 'react';
import type { Backend } from './backend';
import type { Member, Session } from './types';

const BackendContext = createContext<Backend | null>(null);

export function BackendProvider({ backend, children }: { backend: Backend; children: ReactNode }) {
  return <BackendContext.Provider value={backend}>{children}</BackendContext.Provider>;
}

export function useBackend(): Backend {
  const backend = useContext(BackendContext);
  if (!backend) throw new Error('useBackend must be used inside <BackendProvider>');
  return backend;
}

const SessionContext = createContext<Session | null>(null);

/** Provided by <App> once someone is signed in. */
export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export interface CurrentSession extends Session {
  me: Member;
  partner: Member;
  memberIds: string[];
  /** "You" for the current user, the display name otherwise. */
  nameOf: (memberId: string) => string;
}

export function useCurrentSession(): CurrentSession {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useCurrentSession must be used inside <SessionProvider>');
  const members = session.group.members;
  const me = members.find((m) => m.id === session.memberId)!;
  const partner = members.find((m) => m.id !== session.memberId) ?? me;
  return {
    ...session,
    me,
    partner,
    memberIds: members.map((m) => m.id),
    nameOf: (id) =>
      id === session.memberId ? 'You' : (members.find((m) => m.id === id)?.displayName ?? 'Unknown'),
  };
}
