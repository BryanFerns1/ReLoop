import { useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileUp, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { ErrorState, FormAlert } from '@/components/shared/ErrorState';
import { Pagination } from '@/components/shared/Pagination';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/Dialog';
import { useToast } from '@/components/ui/Toast';
import { useWorkspace } from '@/hooks/useWorkspace';
import { documentApi, qk } from '@/services/api';
import { API_BASE_URL } from '@/services/http';
import { errorMessage, formatDateTime, titleCase } from '@/lib/format';
import type { DocumentRead, DocumentType } from '@/types/api';

const PAGE_SIZE = 10;
const DOCUMENT_TYPES: Array<{ value: DocumentType; label: string }> = [
  { value: 'assay', label: 'Assay / test report' },
  { value: 'registration', label: 'Registration certificate' },
  { value: 'factory_license', label: 'Factory licence' },
  { value: 'other', label: 'Other' },
];

function parseCorrections(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const index = trimmed.indexOf(':');
    if (index <= 0) throw new Error(`"${trimmed}" must be written as key: value.`);
    result[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim();
  }
  return result;
}

export function VerificationPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { canManage } = useWorkspace();

  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState<DocumentType>('assay');
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [text, setText] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');
  const [corrections, setCorrections] = useState('');
  const [reviewError, setReviewError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const documents = useQuery({
    queryKey: qk.documents,
    queryFn: () => documentApi.list({ page, page_size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const rows = documents.data?.items ?? [];
  const selected: DocumentRead | undefined = rows.find((row) => row.id === selectedId) ?? rows[0];

  const extraction = useQuery({
    queryKey: qk.extraction(selected?.id ?? 'none'),
    queryFn: () => documentApi.extraction(selected!.id),
    enabled: Boolean(selected),
  });

  const runs = useQuery({
    queryKey: [...qk.extraction(selected?.id ?? 'none'), 'runs'],
    queryFn: () => documentApi.runs(selected!.id, { page: 1, page_size: 20 }),
    enabled: Boolean(selected),
  });

  const invalidateDocument = (documentId: string) => {
    void queryClient.invalidateQueries({ queryKey: qk.extraction(documentId) });
    void queryClient.invalidateQueries({ queryKey: qk.documents });
    void queryClient.invalidateQueries({ queryKey: ['matches'] });
  };

  const runText = useMutation({
    mutationFn: () => documentApi.submitText(selected!.id, text),
    onSuccess: (run) => {
      invalidateDocument(selected!.id);
      toast({
        title: run.status === 'extracted' ? 'Extraction complete' : 'Extraction failed',
        description:
          run.status === 'extracted'
            ? 'Values are pending human review. They are not verified until approved.'
            : run.error ?? 'No values were recognised in the supplied text.',
        variant: run.status === 'extracted' ? 'success' : 'error',
      });
    },
    onError: (caught) => setReviewError(errorMessage(caught)),
  });

  const review = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error('No document selected.');
      return documentApi.review(selected.id, {
        approve: true,
        corrections: parseCorrections(corrections),
        notes: reviewNotes.trim() || null,
      });
    },
    onSuccess: () => {
      invalidateDocument(selected!.id);
      toast({ title: 'Extraction approved', description: 'Values are marked confirmed by a human reviewer.', variant: 'success' });
      setCorrections('');
      setReviewNotes('');
    },
    onError: (caught) => setReviewError(errorMessage(caught)),
  });

  const upload = async () => {
    if (!file) return;
    setUploading(true);
    setUploadError('');
    try {
      const registered = await documentApi.createUploadUrl({
        file_name: file.name,
        content_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        document_type: documentType,
      });
      if (/^https?:\/\//i.test(registered.upload_url) && !registered.upload_url.startsWith(API_BASE_URL)) {
        const response = await fetch(registered.upload_url, {
          method: 'PUT',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        });
        if (!response.ok) throw new Error('The storage provider rejected the upload.');
      } else {
        await documentApi.uploadContent(registered.upload_url, file);
      }
      const isText = file.type.startsWith('text/') || file.name.endsWith('.txt');
      if (isText) {
        const content = await file.text();
        setSelectedId(registered.document.id);
        setText(content);
      }
      void queryClient.invalidateQueries({ queryKey: qk.documents });
      toast({
        title: 'Document uploaded',
        description: isText
          ? 'Text pre-filled below. Run extraction, then review the values.'
          : 'Stored privately. OCR is not enabled in this environment; paste the report text to extract values.',
        variant: 'success',
      });
      setUploadOpen(false);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
    } catch (caught) {
      setUploadError(errorMessage(caught));
    } finally {
      setUploading(false);
    }
  };

  const extractionFields = extraction.data ? Object.entries(extraction.data.fields ?? {}) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assay & QA · Human review required"
        title="Material Verification"
        description="Upload evidence, inspect extracted values with provenance, and approve or correct them."
        actions={
          canManage ? (
            <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
              <DialogTrigger asChild>
                <Button variant="primary" size="sm">
                  <FileUp className="h-4 w-4" /> Upload report
                </Button>
              </DialogTrigger>
              <DialogContent title="Upload document" description="Stored privately; extraction never verifies a material.">
                <div className="space-y-3">
                  {uploadError && <FormAlert message={uploadError} />}
                  <div>
                    <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">Document type</p>
                    <Select
                      value={documentType}
                      onValueChange={(value) => setDocumentType(value as DocumentType)}
                      options={DOCUMENT_TYPES}
                    />
                  </div>
                  <input
                    ref={fileInput}
                    type="file"
                    accept=".txt,.pdf,.png,.jpg,.jpeg,text/plain,application/pdf,image/png,image/jpeg"
                    onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                    aria-label="Document file"
                    className="block w-full text-xs text-[var(--text-secondary)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--btn-primary-bg)] file:px-3 file:py-2 file:text-xs file:font-medium file:text-[var(--btn-primary-fg)]"
                  />
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Maximum 10 MiB. Supported types: plain text, PDF, PNG, JPEG. Extraction is regex-based;
                    no OCR or laboratory verification is performed.
                  </p>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setUploadOpen(false)}>
                      Cancel
                    </Button>
                    <Button variant="primary" disabled={!file || uploading} onClick={() => void upload()}>
                      {uploading ? 'Uploading…' : 'Upload'}
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          ) : undefined
        }
      />

      {documents.isPending ? (
        <LoadingIndicator label="Loading documents" />
      ) : documents.isError ? (
        <ErrorState error={documents.error} onRetry={() => void documents.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-8 w-8" />}
          title="No documents uploaded"
          description="Attach an assay or registration document, then review the extracted values."
        />
      ) : (
        <div className="space-y-4">
          <DataTable
            data={rows}
            keyExtractor={(row) => row.id}
            columns={[
              {
                key: 'file_name',
                header: 'Document',
                render: (row) => (
                  <div>
                    <p className="font-medium">{row.file_name}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{titleCase(row.document_type)}</p>
                  </div>
                ),
              },
              {
                key: 'extraction_status',
                header: 'Extraction',
                render: (row) => <Badge variant="outline">{titleCase(row.extraction_status)}</Badge>,
              },
              {
                key: 'review_status',
                header: 'Review',
                render: (row) => (
                  <Badge variant={row.review_status === 'confirmed' ? 'accent' : 'outline'}>
                    {titleCase(row.review_status)}
                  </Badge>
                ),
              },
              {
                key: 'created_at',
                header: 'Uploaded',
                render: (row) => formatDateTime(row.created_at),
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (row) => (
                  <Button size="sm" variant={row.id === selected?.id ? 'primary' : 'outline'} onClick={() => setSelectedId(row.id)}>
                    Inspect
                  </Button>
                ),
              },
            ]}
          />
          <Pagination
            page={documents.data!.page}
            pages={documents.data!.pages}
            total={documents.data!.total}
            hasNext={documents.data!.has_next}
            onPageChange={setPage}
            itemLabel="documents"
          />
        </div>
      )}

      {selected && (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold">{selected.file_name}</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {titleCase(selected.document_type)} · uploaded {formatDateTime(selected.created_at)} ·{' '}
                {(selected.size_bytes / 1024).toFixed(1)} KiB
              </p>
            </div>
            <div className="flex gap-2">
              <Badge variant="outline">{titleCase(selected.extraction_status)}</Badge>
              <Badge variant={selected.review_status === 'confirmed' ? 'accent' : 'outline'}>
                {titleCase(selected.review_status)}
              </Badge>
            </div>
          </div>

          {extraction.isPending ? (
            <div className="mt-4">
              <LoadingIndicator label="Loading extraction" />
            </div>
          ) : extraction.isError ? (
            <div className="mt-4">
              <ErrorState error={extraction.error} onRetry={() => void extraction.refetch()} />
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {extractionFields.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  No extracted values yet. Submit the report text below to run the deterministic extractor.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-[var(--border)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--table-header-bg)]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Field</th>
                        <th className="px-3 py-2 font-medium">Value</th>
                        <th className="px-3 py-2 font-medium">Confidence</th>
                        <th className="px-3 py-2 font-medium">Provenance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {extractionFields.map(([key, raw]) => {
                        const field = raw as { value?: unknown; confidence?: number; method?: string };
                        const provenance = (extraction.data?.provenance ?? {})[key] as
                          | { page?: number; span?: number[]; method?: string }
                          | undefined;
                        return (
                          <tr key={key}>
                            <td className="px-3 py-2 font-medium">{titleCase(key)}</td>
                            <td className="px-3 py-2">
                              {typeof field.value === 'object'
                                ? JSON.stringify(field.value)
                                : String(field.value ?? '—')}
                            </td>
                            <td className="px-3 py-2">
                              {typeof field.confidence === 'number'
                                ? `${Math.round(field.confidence * 100)}%`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-[var(--text-secondary)]">
                              {provenance
                                ? [provenance.method, provenance.page ? `p.${provenance.page}` : null, provenance.span ? `chars ${provenance.span[0]}–${provenance.span[1]}` : null]
                                    .filter(Boolean)
                                    .join(' · ')
                                : field.method ?? '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="text-[11px] text-[var(--text-secondary)]">
                Extraction is a text-matching aid, not laboratory verification. Values become usable only
                after an owner or admin reviews them.
              </p>

              {canManage && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-2 rounded-md border border-[var(--border)] p-3">
                    <p className="text-xs font-medium">Run extraction from report text</p>
                    <Textarea
                      value={text}
                      onChange={(event) => setText(event.target.value)}
                      placeholder={'Material: Foundry Silica Sand\nSample ID: BGM-401\nSiO2: 96.4%'}
                      aria-label="Report text"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={text.trim().length < 5 || runText.isPending}
                      onClick={() => runText.mutate()}
                    >
                      {runText.isPending ? 'Extracting…' : 'Run extraction'}
                    </Button>
                  </div>

                  <div className="space-y-2 rounded-md border border-[var(--border)] p-3">
                    <p className="text-xs font-medium">Human review</p>
                    <Textarea
                      value={corrections}
                      onChange={(event) => setCorrections(event.target.value)}
                      placeholder={'Corrections, one per line:\nlaboratory: Belagavi Materials Lab'}
                      aria-label="Corrections"
                    />
                    <Input
                      value={reviewNotes}
                      onChange={(event) => setReviewNotes(event.target.value)}
                      placeholder="Review note (stored with the provenance)"
                      aria-label="Review note"
                    />
                    {reviewError && <FormAlert message={reviewError} />}
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={review.isPending}
                      onClick={() => {
                        try {
                          parseCorrections(corrections);
                        } catch (caught) {
                          setReviewError(caught instanceof Error ? caught.message : 'Invalid corrections.');
                          return;
                        }
                        setReviewError('');
                        review.mutate();
                      }}
                    >
                      {review.isPending ? 'Saving…' : 'Approve extracted values'}
                    </Button>
                  </div>
                </div>
              )}

              {(runs.data?.items.length ?? 0) > 0 && (
                <div className="space-y-1">
                  <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Extraction runs
                  </p>
                  {runs.data!.items.map((run) => (
                    <div key={run.id} className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <Badge variant={run.status === 'extracted' ? 'accent' : 'outline'}>{titleCase(run.status)}</Badge>
                      <span>{run.provider ?? 'extractor'}</span>
                      <span>· {run.model_version ?? 'unversioned'}</span>
                      <span>· {formatDateTime(run.started_at)}</span>
                      {run.error && <span className="text-[var(--status-warning)]">· {run.error}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
