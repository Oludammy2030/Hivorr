import { useEffect, useState } from "react"

import { ArrowLeft, Briefcase, MessageCircle, Send } from "lucide-react"
import { useSearchParams } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { Button, TextField, colorTokens, fontTokens, shadowTokens } from "@hivorr/design"
import type { Message, MessageThread, MessageThreadContext } from "@hivorr/shared"

import { denialFrom } from "@/app/client"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@/app/client"
import { expectResult } from "@/app/client"
import { ClientScreen } from "../../../app/shells/client-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  PageHeader,
  SelectField,
  formatDateTime,
  useBreakpoint,
} from "@hivorr/design"

const CONTEXT_TYPES: readonly MessageThreadContext[] = ["job", "engagement", "milestone", "dispute"]

const CONTEXT_LABELS: Readonly<Record<MessageThreadContext, string>> = {
  job: "Job",
  engagement: "Engagement",
  milestone: "Milestone",
  dispute: "Dispute",
  order: "Order",
  errand: "Errand",
  delivery: "Delivery",
}

export interface ClientMessagesViewProps {
  readonly session: SessionResponse
  readonly threads: readonly MessageThread[]
  readonly selectedThreadId: string
  readonly onSelectThread: (threadId: string) => void
  readonly messages: readonly Message[]
  readonly loadingThreads?: boolean
  readonly loadingMessages?: boolean
  readonly denial?: DenialCopy
  readonly threadSearch: string
  readonly onThreadSearchChange: (value: string) => void
  readonly newThreadOpen: boolean
  readonly onToggleNewThread: () => void
  readonly newContextType: MessageThreadContext
  readonly onNewContextTypeChange: (value: MessageThreadContext) => void
  readonly newContextId: string
  readonly onNewContextIdChange: (value: string) => void
  readonly onCreateThread: () => void
  readonly newThreadBusy?: boolean
  readonly newThreadDenial?: DenialCopy
  readonly messageBody: string
  readonly onMessageBodyChange: (value: string) => void
  readonly onSendMessage: () => void
  readonly sendBusy?: boolean
  readonly onMarkRead: () => void
  readonly markBusy?: boolean
  readonly notice?: string
  readonly actionDenial?: DenialCopy
  readonly onDismissActionDenial?: () => void
  readonly mobileShowChat: boolean
  readonly onBackToList: () => void
}

export function ClientMessagesView({
  session,
  threads,
  selectedThreadId,
  onSelectThread,
  messages,
  loadingThreads = false,
  loadingMessages = false,
  denial,
  threadSearch,
  onThreadSearchChange,
  newThreadOpen,
  onToggleNewThread,
  newContextType,
  onNewContextTypeChange,
  newContextId,
  onNewContextIdChange,
  onCreateThread,
  newThreadBusy = false,
  newThreadDenial,
  messageBody,
  onMessageBodyChange,
  onSendMessage,
  sendBusy = false,
  onMarkRead,
  markBusy = false,
  notice,
  actionDenial,
  onDismissActionDenial,
  mobileShowChat,
  onBackToList,
}: ClientMessagesViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const selectedThread = threads.find((thread) => thread.id === selectedThreadId)
  const normalizedSearch = threadSearch.trim().toLowerCase()
  const visibleThreads =
    normalizedSearch.length === 0
      ? threads
      : threads.filter((thread) =>
          `${thread.contextType} ${thread.contextId}`.toLowerCase().includes(normalizedSearch),
        )

  const listPane = (
    <div
      style={{
        width: isDesktop ? 320 : "100%",
        flexShrink: 0,
        background: colorTokens.surface,
        borderRight: isDesktop ? `1px solid ${colorTokens.border}` : "none",
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
      }}
    >
      <div style={{ padding: 16, borderBottom: `1px solid ${colorTokens.border}` }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 12,
            gap: 8,
          }}
        >
          <h2
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 700,
              fontSize: 15,
              color: colorTokens.ink,
            }}
          >
            Messages
          </h2>
          <Button size="sm" variant="secondary" onClick={onToggleNewThread}>
            {newThreadOpen ? "Cancel" : "New thread"}
          </Button>
        </div>
        <TextField
          label="Search conversations"
          value={threadSearch}
          onChange={(event) => onThreadSearchChange(event.target.value)}
          placeholder="Search by context"
        />
        {newThreadOpen ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              onCreateThread()
            }}
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: `1px solid ${colorTokens.border}`,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <SelectField
              label="Context type"
              value={newContextType}
              onChange={(value) => onNewContextTypeChange(value as MessageThreadContext)}
              options={CONTEXT_TYPES.map((type) => ({
                value: type,
                label: CONTEXT_LABELS[type],
              }))}
              emptyLabel="Select context"
            />
            <TextField
              label="Context ID"
              value={newContextId}
              onChange={(event) => onNewContextIdChange(event.target.value)}
              placeholder="UUID of the job, engagement, milestone or dispute"
              required
              disabled={newThreadBusy}
            />
            <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5 }}>
              The server derives both participants from the context. A job thread opens once the job
              has an accepted professional.
            </p>
            {newThreadDenial ? <DenialNotice denial={newThreadDenial} /> : null}
            <Button type="submit" size="sm" disabled={newThreadBusy}>
              {newThreadBusy ? "Opening…" : "Open thread"}
            </Button>
          </form>
        ) : null}
      </div>

      <div style={{ flex: 1, overflowY: "auto" }}>
        {loadingThreads ? (
          <p role="status" style={{ padding: 16, color: colorTokens.gray, fontSize: 12 }}>
            Loading conversations…
          </p>
        ) : threads.length === 0 ? (
          <div style={{ padding: 16 }}>
            <EmptyState
              icon={<MessageCircle size={22} color={colorTokens.brand} />}
              title="No conversations yet"
              description="Open a thread from a job, engagement, milestone or dispute context to start messaging."
            />
          </div>
        ) : visibleThreads.length === 0 ? (
          <p style={{ padding: 16, color: colorTokens.gray, fontSize: 12 }}>
            No conversation matches this search.
          </p>
        ) : (
          visibleThreads.map((thread) => {
            const active = thread.id === selectedThreadId
            return (
              <button
                key={thread.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectThread(thread.id)}
                style={{
                  width: "100%",
                  padding: "13px 16px",
                  background: active ? colorTokens.brandTint : colorTokens.surface,
                  textAlign: "left",
                  border: 0,
                  borderBottom: `1px solid ${colorTokens.border}`,
                  display: "flex",
                  gap: 10,
                  alignItems: "center",
                  cursor: "pointer",
                }}
              >
                <span
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    background: active ? colorTokens.surface : colorTokens.surfaceSubtle,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Briefcase size={16} color={colorTokens.brand} />
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span
                    style={{
                      display: "block",
                      fontFamily: fontTokens.display,
                      fontWeight: 700,
                      fontSize: 13,
                      color: colorTokens.ink,
                    }}
                  >
                    {CONTEXT_LABELS[thread.contextType]}
                  </span>
                  <span
                    style={{
                      display: "block",
                      fontSize: 11,
                      color: colorTokens.mutedText,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {thread.contextId}
                  </span>
                  <span
                    style={{
                      display: "block",
                      fontSize: 10,
                      color: colorTokens.mutedText,
                      marginTop: 2,
                    }}
                  >
                    Updated {formatDateTime(thread.updatedAt)}
                  </span>
                </span>
              </button>
            )
          })
        )}
      </div>
    </div>
  )

  const chatPane = selectedThread ? (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
      <div
        style={{
          padding: "14px 18px",
          background: colorTokens.surface,
          borderBottom: `1px solid ${colorTokens.border}`,
          display: "flex",
          alignItems: "center",
          gap: 10,
          flexShrink: 0,
          flexWrap: "wrap",
        }}
      >
        {isMobile ? (
          <Button size="sm" variant="ghost" onClick={onBackToList} icon={<ArrowLeft size={14} />}>
            Back
          </Button>
        ) : null}
        <div style={{ flex: 1, minWidth: 140 }}>
          <p
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 700,
              fontSize: 14,
              color: colorTokens.ink,
            }}
          >
            {CONTEXT_LABELS[selectedThread.contextType]}
          </p>
          <p style={{ fontSize: 11, color: colorTokens.mutedText, wordBreak: "break-all" }}>
            {selectedThread.contextId}
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={markBusy || messages.length === 0}
          onClick={onMarkRead}
        >
          {markBusy ? "Marking…" : "Mark read"}
        </Button>
      </div>

      <div
        style={{
          background: colorTokens.brandTint,
          padding: "8px 14px",
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexShrink: 0,
        }}
      >
        <Briefcase size={13} color={colorTokens.brand} />
        <span style={{ fontSize: 12, fontWeight: 600, color: colorTokens.brand }}>
          {CONTEXT_LABELS[selectedThread.contextType]} thread
        </span>
      </div>

      {notice ? (
        <p role="status" style={{ padding: "8px 16px", fontSize: 12, color: colorTokens.success }}>
          {notice}
        </p>
      ) : null}
      {actionDenial && onDismissActionDenial ? (
        <div style={{ padding: "10px 16px 0" }}>
          <DenialNotice denial={actionDenial} onDismiss={onDismissActionDenial} />
        </div>
      ) : null}

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "16px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          background: colorTokens.surfaceMuted,
          minHeight: 220,
        }}
      >
        {loadingMessages ? (
          <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
            Loading messages…
          </p>
        ) : messages.length === 0 ? (
          <p style={{ color: colorTokens.gray, fontSize: 12, textAlign: "center", margin: "auto" }}>
            No messages yet. Send the first message.
          </p>
        ) : (
          messages.map((message) => {
            const own = message.senderAccountId === session.accountId
            return (
              <div
                key={message.id}
                style={{ display: "flex", justifyContent: own ? "flex-end" : "flex-start" }}
              >
                <div
                  style={{
                    maxWidth: "78%",
                    background: own ? colorTokens.brand : colorTokens.surface,
                    borderRadius: own ? "18px 18px 4px 18px" : "18px 18px 18px 4px",
                    padding: "11px 14px",
                    boxShadow: shadowTokens.rest,
                  }}
                >
                  <p
                    style={{
                      fontSize: 13,
                      color: own ? colorTokens.surface : colorTokens.ink,
                      lineHeight: 1.5,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                    }}
                  >
                    {message.body}
                  </p>
                  <p
                    style={{
                      fontSize: 10,
                      color: own ? colorTokens.onBrandSoft : colorTokens.mutedText,
                      marginTop: 4,
                      textAlign: "right",
                    }}
                  >
                    {own ? "You" : "Other participant"} · {formatDateTime(message.createdAt)}
                  </p>
                </div>
              </div>
            )
          })
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSendMessage()
        }}
        style={{
          padding: "12px 16px",
          background: colorTokens.surface,
          borderTop: `1px solid ${colorTokens.border}`,
          display: "flex",
          gap: 10,
          alignItems: "center",
          flexShrink: 0,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <TextField
            label="Message"
            value={messageBody}
            onChange={(event) => onMessageBodyChange(event.target.value)}
            placeholder="Type a message..."
            disabled={sendBusy}
            maxLength={4000}
          />
        </div>
        <Button
          type="submit"
          disabled={sendBusy || messageBody.trim().length === 0}
          icon={<Send size={15} />}
          style={{ marginTop: 22 }}
        >
          {sendBusy ? "Sending…" : "Send"}
        </Button>
      </form>
    </div>
  ) : (
    <div
      style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <EmptyState
        icon={<MessageCircle size={22} color={colorTokens.brand} />}
        title="Select a conversation"
        description="Choose a thread from the list or open a new thread from a job, engagement, milestone or dispute context."
      />
    </div>
  )

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto" }}>
      <PageHeader
        eyebrow="Messages"
        title="Messages"
        description="Coordinate with the other party in a context-scoped thread. Only thread participants can read or send messages."
      />
      {denial ? <DenialNotice denial={denial} /> : null}

      <Card padding={0} style={{ overflow: "hidden" }}>
        <div
          style={{
            display: "flex",
            minHeight: isMobile ? 520 : 560,
            maxHeight: isMobile ? undefined : "70vh",
          }}
        >
          {isDesktop ? (
            <>
              {listPane}
              {chatPane}
            </>
          ) : mobileShowChat && selectedThread ? (
            chatPane
          ) : (
            listPane
          )}
        </div>
      </Card>
    </div>
  )
}

export function MessagesContainer({ session }: { readonly session: SessionResponse }) {
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const [selectedThreadId, setSelectedThreadId] = useState(() => searchParams.get("threadId") ?? "")
  const [mobileShowChat, setMobileShowChat] = useState(false)
  const [threadSearch, setThreadSearch] = useState("")
  const [newThreadOpen, setNewThreadOpen] = useState(() => Boolean(searchParams.get("contextId")))
  const [newContextType, setNewContextType] = useState<MessageThreadContext>(() => {
    const requested = searchParams.get("contextType")
    return CONTEXT_TYPES.includes(requested as MessageThreadContext)
      ? (requested as MessageThreadContext)
      : "job"
  })
  const [newContextId, setNewContextId] = useState(() => searchParams.get("contextId") ?? "")
  const [newThreadBusy, setNewThreadBusy] = useState(false)
  const [newThreadDenial, setNewThreadDenial] = useState<DenialCopy | undefined>()
  const [messageBody, setMessageBody] = useState("")
  const [sendBusy, setSendBusy] = useState(false)
  const [markBusy, setMarkBusy] = useState(false)
  const [notice, setNotice] = useState<string | undefined>()
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()

  const threadsQuery = useQuery({
    queryKey: ["client", "threads"],
    queryFn: async () =>
      expectResult(await apiClient.listMessagingThreads()) as unknown as readonly MessageThread[],
  })
  const threads = threadsQuery.data ?? []

  useEffect(() => {
    const requested = searchParams.get("threadId")
    if (requested && threads.some((thread) => thread.id === requested)) {
      setSelectedThreadId(requested)
      return
    }
    if (threads.length > 0 && !threads.some((thread) => thread.id === selectedThreadId)) {
      setSelectedThreadId(threads[0]?.id ?? "")
    }
  }, [searchParams, selectedThreadId, threads])

  const messagesQuery = useQuery({
    queryKey: ["client", "messages", selectedThreadId],
    queryFn: async () =>
      expectResult(
        await apiClient.listMessagingMessages({
          threadId: selectedThreadId,
        }),
      ) as unknown as readonly Message[],
    enabled: selectedThreadId.length > 0,
  })
  const messages = messagesQuery.data ?? []

  function selectThread(threadId: string) {
    setSelectedThreadId(threadId)
    setMobileShowChat(true)
    setActionDenial(undefined)
    setNotice(undefined)
  }

  async function createThread() {
    setNewThreadBusy(true)
    setNewThreadDenial(undefined)
    try {
      const created = expectResult(
        await apiClient.createMessagingThread({
          contextType: newContextType,
          contextId: newContextId.trim(),
        }),
      ) as unknown as MessageThread
      await queryClient.invalidateQueries({ queryKey: ["client", "threads"] })
      setSelectedThreadId(created.id)
      setMobileShowChat(true)
      setNewThreadOpen(false)
      setNewContextId("")
    } catch (error) {
      setNewThreadDenial(denialFrom(error))
    } finally {
      setNewThreadBusy(false)
    }
  }

  async function sendMessage() {
    const body = messageBody.trim()
    if (!selectedThreadId || body.length === 0) return
    setSendBusy(true)
    setActionDenial(undefined)
    setNotice(undefined)
    try {
      await expectResult(
        await apiClient.sendMessagingMessage(
          { threadId: selectedThreadId },
          { body },
          { "Idempotency-Key": crypto.randomUUID() },
        ),
      )
      setMessageBody("")
      await queryClient.invalidateQueries({
        queryKey: ["client", "messages", selectedThreadId],
      })
      await queryClient.invalidateQueries({ queryKey: ["client", "threads"] })
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setSendBusy(false)
    }
  }

  async function markRead() {
    const last = messages[messages.length - 1]
    if (!selectedThreadId || !last) return
    setMarkBusy(true)
    setActionDenial(undefined)
    try {
      await expectResult(
        await apiClient.markMessagingThreadRead(
          { threadId: selectedThreadId },
          { lastReadMessageId: last.id },
        ),
      )
      setNotice("Conversation marked read.")
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setMarkBusy(false)
    }
  }

  const error = threadsQuery.error ?? messagesQuery.error

  return (
    <ClientMessagesView
      session={session}
      threads={threads}
      selectedThreadId={selectedThreadId}
      onSelectThread={selectThread}
      messages={messages}
      loadingThreads={threadsQuery.isPending}
      loadingMessages={messagesQuery.isPending && selectedThreadId.length > 0}
      denial={error ? denialFrom(error) : undefined}
      threadSearch={threadSearch}
      onThreadSearchChange={setThreadSearch}
      newThreadOpen={newThreadOpen}
      onToggleNewThread={() => {
        setNewThreadOpen((open) => !open)
        setNewThreadDenial(undefined)
      }}
      newContextType={newContextType}
      onNewContextTypeChange={setNewContextType}
      newContextId={newContextId}
      onNewContextIdChange={setNewContextId}
      onCreateThread={() => void createThread()}
      newThreadBusy={newThreadBusy}
      newThreadDenial={newThreadDenial}
      messageBody={messageBody}
      onMessageBodyChange={setMessageBody}
      onSendMessage={() => void sendMessage()}
      sendBusy={sendBusy}
      onMarkRead={() => void markRead()}
      markBusy={markBusy}
      notice={notice}
      actionDenial={actionDenial}
      onDismissActionDenial={() => setActionDenial(undefined)}
      mobileShowChat={mobileShowChat}
      onBackToList={() => setMobileShowChat(false)}
    />
  )
}

export function ClientMessagesScreen() {
  return (
    <ClientScreen active="client-messages">
      {(session) => <MessagesContainer session={session} />}
    </ClientScreen>
  )
}
