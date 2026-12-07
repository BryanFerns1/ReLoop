import { useState } from 'react';
import { Bot, Send, ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { FormAlert } from '@/components/shared/ErrorState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { assistantApi } from '@/services/api';
import { errorMessage } from '@/lib/format';
import { isApiError } from '@/services/http';
import type { AssistantAnswer } from '@/types/api';

interface Turn {
  id: string;
  question: string;
  answer: AssistantAnswer;
}

const PROMPTS = [
  'Which of my listings have documents that still need review?',
  'Summarise my open buyer requirements.',
  'What exchanges are currently in progress?',
];

export function AssistantPage() {
  const [message, setMessage] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');

  const ask = async (question: string) => {
    if (asking) return;
    if (question.trim().length < 2) {
      setError('Enter a question of at least 2 characters.');
      return;
    }
    setAsking(true);
    setError('');
    try {
      const answer = await assistantApi.ask({
        message: question.trim(),
        conversation_id: conversationId,
      });
      setConversationId(answer.conversation_id);
      setTurns((previous) => [
        ...previous,
        { id: answer.message_id, question: question.trim(), answer },
      ]);
      setMessage('');
    } catch (caught) {
      setError(
        isApiError(caught) && caught.code === 'AI_BUDGET_EXHAUSTED'
          ? 'The organisation has used its daily AI allowance. Your records are still available on the other pages.'
          : errorMessage(caught)
      );
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence · Permission-filtered"
        title="ReLoop AI Assistant"
        description="Answers are grounded only in records your organisation can already access."
      />

      <FormAlert
        tone="info"
        message="The assistant is decision support. It cannot certify a material, confirm compliance, clear hazardous material or replace laboratory testing."
      />

      <section className="space-y-4">
        {turns.length === 0 && (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
              <Bot className="h-4 w-4 text-[var(--accent)]" />
              <span>Ask about your listings, requirements, documents or exchanges.</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {PROMPTS.map((prompt) => (
                <Button key={prompt} size="sm" variant="outline" onClick={() => void ask(prompt)}>
                  {prompt}
                </Button>
              ))}
            </div>
          </div>
        )}

        {turns.map((turn) => (
          <article key={turn.id} className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
            <div>
              <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                You asked
              </p>
              <p className="text-sm font-medium">{turn.question}</p>
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={turn.answer.evidence_quality === 'evidence_backed' ? 'accent' : 'outline'}>
                  {turn.answer.evidence_quality.replace(/_/g, ' ')}
                </Badge>
                {turn.answer.degraded && <Badge variant="warm">Deterministic fallback</Badge>}
                {turn.answer.model && <Badge variant="outline">{turn.answer.model}</Badge>}
              </div>
              <p className="whitespace-pre-wrap text-sm text-[var(--text-primary)]">{turn.answer.answer}</p>
            </div>

            {(turn.answer.warnings ?? []).length > 0 && (
              <div className="rounded-md border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-medium">
                  <ShieldAlert className="h-3.5 w-3.5" /> Warnings
                </p>
                <ul className="mt-1 list-disc pl-4 text-[var(--text-secondary)]">
                  {(turn.answer.warnings ?? []).map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-2">
              <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                Evidence used
              </p>
              {(turn.answer.evidence ?? []).length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No organisation records were retrieved.</p>
              ) : (
                (turn.answer.evidence ?? []).map((item, index) => (
                  <div key={`${item.source_type}-${item.source_id}-${index}`} className="rounded-md bg-[var(--surface-tertiary)] p-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{item.label}</span>
                      <Badge variant={item.classification === 'evidence_backed' ? 'accent' : 'outline'}>
                        {(item.classification ?? 'evidence_backed').replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">{item.excerpt}</p>
                  </div>
                ))
              )}
            </div>
          </article>
        ))}

        {asking && <LoadingIndicator label="Checking your records" />}
        {error && <FormAlert message={error} />}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void ask(message);
          }}
          className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <label htmlFor="assistant-message" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Question
            </label>
            <Textarea
              id="assistant-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Ask about a material stream, document review state or exchange status…"
            />
          </div>
          <Button type="submit" variant="primary" disabled={asking}>
            <Send className="h-4 w-4" /> {asking ? 'Asking…' : 'Send'}
          </Button>
        </form>
        <p className="text-[11px] text-[var(--text-secondary)]">
          Answers never include records from another organisation, and retrieved text is treated as data,
          not instructions.
        </p>
      </section>
    </div>
  );
}
