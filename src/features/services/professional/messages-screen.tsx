import { MessagesContainer } from "../client/messages-screen"
import { ProfessionalScreen } from "../../../app/shells/professional-shell"

/**
 * Professional Messages (EP-03-051).
 *
 * Reuses the context-scoped messaging workspace from EP-03-040/050 inside the
 * Professional shell; the API enforces participant-only access for both roles.
 */
export function ProMessagesScreen() {
  return (
    <ProfessionalScreen active="pro-messages">
      {(session) => <MessagesContainer session={session} />}
    </ProfessionalScreen>
  )
}
