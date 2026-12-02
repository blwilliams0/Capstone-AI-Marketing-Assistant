import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { advisorAttachmentLabel, advisorMessageIssue, type AskRequest, type AskResponse, type CreativeEvent, type DocumentAttachment, type VisualAsset } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { readDismissedProposals } from './proposalDismissals';

export type AdvisorPhoto = Pick<VisualAsset, 'id' | 'label'>;

export interface AdvisorInput {
  text: string;
  photos?: AdvisorPhoto[];
  documents?: DocumentAttachment[];
  routineDocumentPolicy?: AskRequest['routineDocumentPolicy'];
}

export interface AdvisorSubmission extends AdvisorInput {
  conversationId?: string;
  feedEvaluationId?: string;
  mode?: AskRequest['mode'];
  performanceWindow?: AskRequest['performanceWindow'];
  structuredReview?: boolean;
}

interface Attempt extends AdvisorSubmission {
  id: string;
  createdAt: string;
  startId?: string;
}

type InFlight = Attempt & { stopped?: boolean };
export type Failure = Attempt & { error: string; uncertain: boolean };
export type Receipt = Attempt & { result: AskResponse | { conversationId: string; event: CreativeEvent }; reconciled?: boolean };

export interface AdvisorDraft {
  text: string;
  composerKey?: string;
  recovered?: Failure;
  previousText?: string;
}

interface AdvisorNavigation {
  recent?: { search: string; time: number };
  startId: string;
  drafts: Map<string, AdvisorDraft>;
  revealed: Set<string>;
  scrollPositions: Map<string, number>;
  positionedAttempts: Set<string>;
  turnKeys: Map<string, string>;
}
export const advisorResumeMs = 30 * 60_000;
export const freshAdvisorConversation = { freshConversation: true } as const;

interface Submissions {
  navigation: AdvisorNavigation;
  active?: InFlight;
  failures: Failure[];
  saved?: Receipt;
  send: (input: AdvisorSubmission, retryId?: string) => boolean;
  stopWaiting: () => void;
  acknowledgeStart: () => void;
  reconcile: (id: string) => void;
}

const SubmissionContext = createContext<Submissions | null>(null);

export function submittedText(input: AdvisorInput) {
  return input.text || advisorAttachmentLabel(Boolean(input.documents?.length), Boolean(input.photos?.length));
}

interface ReviewResponse {
  eventId: string;
  conversationId: string;
  review: CreativeEvent['payload']['review'];
  simulated: boolean;
}

export function AdvisorSubmissions({ children }: { children: ReactNode }) {
  const { apiFetch } = useAuth();
  const [navigation] = useState<AdvisorNavigation>(() => ({ startId: crypto.randomUUID(), drafts: new Map(), revealed: new Set(),
    scrollPositions: new Map(), positionedAttempts: new Set(), turnKeys: new Map() }));
  const controller = useRef<AbortController | null>(null);
  const [active, setActive] = useState<InFlight>();
  const [failures, setFailures] = useState<Failure[]>([]);
  const [saved, setSaved] = useState<Receipt>();

  useEffect(() => () => controller.current?.abort(), []);
  const reconcile = useCallback((id: string) => {
    setSaved((current) => current?.id === id && !current.reconciled ? { ...current, reconciled: true } : current);
  }, []);

  function discardFailure(id: string) {
    setFailures((previous) => previous.filter((failure) => failure.id !== id));
  }

  function send(input: AdvisorSubmission, retryId?: string) {
    if (controller.current || advisorMessageIssue(input.text, Boolean(input.photos?.length || input.documents?.length))) return false;
    const attempt = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString(),
      startId: input.conversationId ? undefined : navigation.startId };
    const request = new AbortController();
    controller.current = request;
    if (retryId) discardFailure(retryId);
    setActive(attempt);
    void submit(attempt, request);
    return true;
  }

  async function submit(attempt: Attempt, request: AbortController) {
    const { text, photos, documents, conversationId, feedEvaluationId, mode, performanceWindow } = attempt;
    const ids = photos?.map(({ id }) => id);
    const documentIds = documents?.map(({ id }) => id);
    const structured = ids?.length && !documentIds?.length && attempt.structuredReview
      && text.length >= 3 && text.length <= 2000;
    const reviewMode = mode === 'brand_consistency' ? mode : undefined;
    try {
      const response = await apiFetch(structured ? '/api/visual/review' : '/api/assistant/ask', {
        method: 'POST',
        signal: request.signal,
        body: structured
          ? { ids, request: text, conversationId, startConversation: !conversationId, privacyConfirmed: true, mode: reviewMode }
          : { question: text, conversationId, feedEvaluationId, performanceWindow, mode, photoIds: ids, documentIds,
            dismissedProposalIds: readDismissedProposals(conversationId),
            photoPrivacyConfirmed: ids?.length ? true : undefined, documentPrivacyConfirmed: documentIds?.length && !attempt.routineDocumentPolicy ? true : undefined, routineDocumentPolicy: attempt.routineDocumentPolicy },
      });
      if (!response.ok) {
        const { reason } = await response.clone().json().catch(() => ({})) as { reason?: string };
        const error = await readError(response);
        const rejected = reason === 'provider_schema' || reason === 'provider_invalid_request' || reason === 'budget' || reason === 'evaluation_limit' || reason === 'provider_billing' || reason === 'disabled';
        if (!request.signal.aborted) setFailures((previous) => [...previous, { ...attempt, error, uncertain: response.status >= 500 && !rejected }]);
        return;
      }
      let result: Receipt['result'];
      if (structured) {
        const review = await response.json() as ReviewResponse;
        if (!review.conversationId || !review.eventId || !review.review) throw new Error('Missing saved photo review.');
        result = { conversationId: review.conversationId, event: { id: review.eventId, kind: 'review', createdAt: attempt.createdAt,
          assetIds: ids, payload: { request: text, labels: photos?.map(({ label }) => label), review: review.review, simulated: review.simulated, mode: reviewMode } } };
      } else {
        const answer = await response.json() as AskResponse;
        if (!answer.conversationId || typeof answer.answer !== 'string') throw new Error('Missing saved Advisor response.');
        result = answer;
      }
      if (!request.signal.aborted) setSaved({ ...attempt, result });
    } catch {
      if (!request.signal.aborted) setFailures((previous) => [...previous, {
        ...attempt, error: 'Could not confirm that Advisor received the message.', uncertain: true,
      }]);
    } finally {
      if (controller.current === request) {
        controller.current = null;
        if (!request.signal.aborted) setActive(undefined);
      }
    }
  }

  return <SubmissionContext.Provider value={{
    active, failures, saved, send, reconcile, navigation,
    stopWaiting: () => setActive((current) => current && { ...current, stopped: true }),
    acknowledgeStart: () => setSaved((current) => current && { ...current, conversationId: current.result.conversationId }),
  }}>{children}</SubmissionContext.Provider>;
}

export function useAdvisorSubmissions() {
  const context = useContext(SubmissionContext);
  if (!context) throw new Error('Missing Advisor submission provider.');
  return context;
}
