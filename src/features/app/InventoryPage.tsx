import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileUp, Pencil, Plus } from 'lucide-react';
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
import {
  catalogApi,
  documentApi,
  inventoryApi,
  listingApi,
  qk,
} from '@/services/api';
import { API_BASE_URL } from '@/services/http';
import { errorMessage, fieldErrorsFrom, formatQuantity, titleCase } from '@/lib/format';
import { UNITS, type InventoryItemRead, type UnitCode } from '@/types/api';

const PAGE_SIZE = 10;

interface ItemForm {
  title: string;
  category_code: string;
  quantity: string;
  unit_code: UnitCode;
  grade: string;
  location_text: string;
  properties: string;
}

const EMPTY_FORM: ItemForm = {
  title: '',
  category_code: '',
  quantity: '',
  unit_code: 'mt',
  grade: '',
  location_text: '',
  properties: '',
};

function parseProperties(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const separator = trimmed.includes(':') ? ':' : trimmed.includes('=') ? '=' : null;
    if (!separator) throw new Error(`"${trimmed}" is not a key: value pair.`);
    const [key, ...rest] = trimmed.split(separator);
    if (!key.trim() || !rest.join(separator).trim()) {
      throw new Error(`"${trimmed}" is not a key: value pair.`);
    }
    result[key.trim()] = rest.join(separator).trim();
  }
  return result;
}

export function InventoryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { canWrite } = useWorkspace();

  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState<ItemForm>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [publishNow, setPublishNow] = useState(true);
  const [editing, setEditing] = useState<InventoryItemRead | null>(null);
  const [editForm, setEditForm] = useState({ quantity: '', grade: '', location_text: '', is_available: true });
  const [editError, setEditError] = useState('');
  const [uploadItem, setUploadItem] = useState<InventoryItemRead | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState<InventoryItemRead | null>(null);

  const categories = useQuery({
    queryKey: qk.categories,
    queryFn: catalogApi.categories,
    staleTime: 5 * 60_000,
  });

  const inventory = useQuery({
    queryKey: qk.inventory({ page }),
    queryFn: () => inventoryApi.list({ page, page_size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const ownListings = useQuery({
    queryKey: qk.listings({ own_only: true, page: 1 }),
    queryFn: () => listingApi.list({ own_only: true, page: 1, page_size: 100 }),
    placeholderData: keepPreviousData,
  });

  const categoryName = (categoryId: string) =>
    categories.data?.find((item) => item.id === categoryId)?.name ?? 'Uncategorised';

  const refreshInventory = () => {
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['listings'] });
    void queryClient.invalidateQueries({ queryKey: ['matches'] });
    void queryClient.invalidateQueries({ queryKey: ['requirements'] });
  };

  const createItem = useMutation({
    mutationFn: async (values: ItemForm) => {
      const item = await inventoryApi.create({
        title: values.title.trim(),
        category_code: values.category_code,
        quantity: values.quantity,
        unit_code: values.unit_code,
        grade: values.grade.trim() || null,
        location_text: values.location_text.trim(),
        properties: parseProperties(values.properties),
      });
      const listing = await listingApi.create({
        inventory_item_id: item.id,
        title: item.title,
      });
      if (publishNow) await listingApi.publish(listing.id);
      return { item, published: publishNow };
    },
    onSuccess: ({ published }) => {
      refreshInventory();
      toast({
        title: published ? 'Material listed and published' : 'Material added as a draft listing',
        description: published ? 'It is now visible in the marketplace.' : undefined,
        variant: 'success',
      });
      setAddOpen(false);
      setForm(EMPTY_FORM);
      setFormErrors({});
    },
    onError: (caught) => {
      setFormErrors(fieldErrorsFrom(caught));
      setFormError(errorMessage(caught));
    },
  });

  const updateItem = useMutation({
    mutationFn: async () => {
      if (!editing) throw new Error('No item selected.');
      return inventoryApi.update(editing.id, {
        quantity: editForm.quantity,
        grade: editForm.grade.trim() || null,
        location_text: editForm.location_text.trim(),
        is_available: editForm.is_available,
      });
    },
    onSuccess: () => {
      refreshInventory();
      toast({ title: 'Inventory updated', variant: 'success' });
      setEditing(null);
    },
    onError: (caught) => setEditError(errorMessage(caught)),
  });

  const archiveItem = useMutation({
    mutationFn: (item: InventoryItemRead) => inventoryApi.archive(item.id),
    onSuccess: () => {
      refreshInventory();
      toast({ title: 'Inventory item archived', variant: 'success' });
      setConfirmArchive(null);
    },
    onError: (caught) => {
      setConfirmArchive(null);
      toast({ title: 'Could not archive', description: errorMessage(caught), variant: 'error' });
    },
  });

  const publishListing = useMutation({
    mutationFn: (listingId: string) => listingApi.publish(listingId),
    onSuccess: () => {
      refreshInventory();
      toast({ title: 'Listing published to Marketplace', variant: 'success' });
    },
    onError: (caught) =>
      toast({ title: 'Could not publish', description: errorMessage(caught), variant: 'error' }),
  });

  const uploadEvidence = async () => {
    if (!uploadItem || !uploadFile) return;
    setUploading(true);
    setUploadError('');
    try {
      const registered = await documentApi.createUploadUrl({
        file_name: uploadFile.name,
        content_type: uploadFile.type || 'text/plain',
        size_bytes: uploadFile.size,
        document_type: 'assay',
        inventory_item_id: uploadItem.id,
      });
      if (/^https?:\/\//i.test(registered.upload_url) && !registered.upload_url.startsWith(API_BASE_URL)) {
        const response = await fetch(registered.upload_url, {
          method: 'PUT',
          headers: { 'Content-Type': uploadFile.type || 'application/octet-stream' },
          body: uploadFile,
        });
        if (!response.ok) throw new Error('The storage provider rejected the upload.');
      } else {
        await documentApi.uploadContent(registered.upload_url, uploadFile);
      }

      const isText = uploadFile.type.startsWith('text/') || uploadFile.name.endsWith('.txt');
      if (isText) {
        const text = await uploadFile.text();
        await documentApi.submitText(registered.document.id, text);
      }
      void queryClient.invalidateQueries({ queryKey: qk.documents });
      toast({
        title: 'Report uploaded',
        description: isText
          ? 'Extracted values are pending human review on the Verification page.'
          : 'OCR is not enabled in this environment; the file is stored and pending review.',
        variant: 'success',
      });
      setUploadItem(null);
      setUploadFile(null);
    } catch (caught) {
      setUploadError(errorMessage(caught));
    } finally {
      setUploading(false);
    }
  };

  const submitNewItem = (event: React.FormEvent) => {
    event.preventDefault();
    if (createItem.isPending) return;
    const errors: Record<string, string> = {};
    if (form.title.trim().length < 3) errors.title = 'At least 3 characters.';
    if (!form.category_code) errors.category_code = 'Select a category.';
    const quantity = Number(form.quantity);
    if (!form.quantity || Number.isNaN(quantity) || quantity <= 0)
      errors.quantity = 'Enter a quantity greater than zero.';
    if (form.location_text.trim().length < 2) errors.location_text = 'Enter the storage location.';
    if (form.properties.trim()) {
      try {
        parseProperties(form.properties);
      } catch (caught) {
        errors.properties = caught instanceof Error ? caught.message : 'Invalid properties.';
      }
    }
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setFormError('');
    createItem.mutate(form);
  };

  const rows = inventory.data?.items ?? [];
  const listingsByItem = new Map(
    (ownListings.data?.items ?? []).map((listing) => [listing.inventory_item_id, listing])
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Inventory · Live data"
        title="My Facility Inventory"
        description="Add residual materials, attach assay evidence, and publish verified listings."
        actions={
          canWrite ? (
            <Dialog open={addOpen} onOpenChange={setAddOpen}>
              <DialogTrigger asChild>
                <Button variant="primary" size="sm">
                  <Plus className="h-4 w-4" /> Add Material
                </Button>
              </DialogTrigger>
              <DialogContent title="Add Material Stream" description="Create inventory and a draft listing.">
                <form onSubmit={submitNewItem} className="space-y-3" noValidate>
                  {formError && <FormAlert message={formError} />}
                  <div>
                    <label htmlFor="item-title" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Material title
                    </label>
                    <Input
                      id="item-title"
                      value={form.title}
                      onChange={(event) => setForm({ ...form, title: event.target.value })}
                      error={formErrors.title}
                      placeholder="Foundry Silica Sand (Reclaimed)"
                    />
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">Category</p>
                    <Select
                      value={form.category_code}
                      onValueChange={(value) => setForm({ ...form, category_code: value })}
                      placeholder={categories.isPending ? 'Loading categories…' : 'Select a category'}
                      options={(categories.data ?? []).map((item) => ({ value: item.code, label: item.name }))}
                    />
                    {formErrors.category_code && (
                      <p className="mt-1 text-xs text-[var(--status-error)]">{formErrors.category_code}</p>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="item-quantity" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        Quantity
                      </label>
                      <Input
                        id="item-quantity"
                        inputMode="decimal"
                        value={form.quantity}
                        onChange={(event) => setForm({ ...form, quantity: event.target.value })}
                        error={formErrors.quantity}
                        placeholder="42"
                      />
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">Unit</p>
                      <Select
                        value={form.unit_code}
                        onValueChange={(value) => setForm({ ...form, unit_code: value as UnitCode })}
                        options={UNITS.map((unit) => ({ value: unit.value, label: unit.label }))}
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="item-grade" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Grade / Specification
                    </label>
                    <Input
                      id="item-grade"
                      value={form.grade}
                      onChange={(event) => setForm({ ...form, grade: event.target.value })}
                      placeholder="Grade A · <2% moisture"
                    />
                  </div>
                  <div>
                    <label htmlFor="item-location" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Storage location
                    </label>
                    <Input
                      id="item-location"
                      value={form.location_text}
                      onChange={(event) => setForm({ ...form, location_text: event.target.value })}
                      error={formErrors.location_text}
                      placeholder="Udyambag Industrial Area, Belagavi"
                    />
                  </div>
                  <div>
                    <label htmlFor="item-properties" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Declared properties (one key: value per line)
                    </label>
                    <Textarea
                      id="item-properties"
                      value={form.properties}
                      onChange={(event) => setForm({ ...form, properties: event.target.value })}
                      error={formErrors.properties}
                      placeholder={'SiO2: 96.4%\nmoisture: 1.8%'}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={publishNow}
                      onChange={(event) => setPublishNow(event.target.checked)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    Publish to the marketplace immediately
                  </label>
                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="ghost" onClick={() => setAddOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" disabled={createItem.isPending}>
                      {createItem.isPending ? 'Saving…' : publishNow ? 'Save & Publish' : 'Save Draft'}
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          ) : undefined
        }
      />

      {inventory.isPending ? (
        <LoadingIndicator label="Loading inventory" />
      ) : inventory.isError ? (
        <ErrorState error={inventory.error} onRetry={() => void inventory.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No inventory yet"
          description="Add a residual material stream to list it for reuse."
          action={
            canWrite ? (
              <Button variant="primary" size="sm" onClick={() => setAddOpen(true)}>
                Add Material
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          <DataTable
            data={rows}
            keyExtractor={(row) => row.id}
            columns={[
              { key: 'title', header: 'Material' },
              { key: 'category_id', header: 'Category', render: (row) => categoryName(row.category_id) },
              {
                key: 'quantity',
                header: 'Volume',
                render: (row) => (
                  <span>
                    {formatQuantity(row.quantity, row.unit_code)}
                    {Number(row.quantity_reserved) > 0 && (
                      <span className="ml-1 text-xs text-[var(--text-secondary)]">
                        ({formatQuantity(row.quantity_reserved, row.unit_code)} reserved)
                      </span>
                    )}
                  </span>
                ),
              },
              {
                key: 'listing',
                header: 'Listing',
                render: (row) => {
                  const listing = listingsByItem.get(row.id);
                  if (!listing) return <Badge variant="outline">No listing</Badge>;
                  return (
                    <Badge variant={listing.status === 'active' ? 'accent' : 'outline'}>
                      {titleCase(listing.status)}
                    </Badge>
                  );
                },
              },
              {
                key: 'availability',
                header: 'Availability',
                render: (row) => (row.is_available ? 'Available' : 'Unavailable'),
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (row) => {
                  const listing = listingsByItem.get(row.id);
                  return (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canWrite && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditing(row);
                              setEditError('');
                              setEditForm({
                                quantity: String(row.quantity),
                                grade: row.grade ?? '',
                                location_text: row.location_text,
                                is_available: row.is_available,
                              });
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setUploadItem(row);
                              setUploadFile(null);
                              setUploadError('');
                            }}
                          >
                            <FileUp className="h-3.5 w-3.5" /> Attach report
                          </Button>
                          {listing && listing.status === 'draft' && (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={publishListing.isPending}
                              onClick={() => publishListing.mutate(listing.id)}
                            >
                              Publish
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => setConfirmArchive(row)}>
                            Archive
                          </Button>
                        </>
                      )}
                    </div>
                  );
                },
              },
            ]}
          />
          <Pagination
            page={inventory.data!.page}
            pages={inventory.data!.pages}
            total={inventory.data!.total}
            hasNext={inventory.data!.has_next}
            onPageChange={setPage}
            itemLabel="items"
          />
        </div>
      )}

      {/* Edit dialog */}
      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent title={editing?.title ?? 'Edit inventory'} description="Quantities are exact decimals.">
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (updateItem.isPending) return;
              const numeric = Number(editForm.quantity);
              if (!editForm.quantity || Number.isNaN(numeric) || numeric <= 0) {
                setEditError('Quantity must be greater than zero.');
                return;
              }
              if (editForm.location_text.trim().length < 2) {
                setEditError('Enter the storage location.');
                return;
              }
              setEditError('');
              updateItem.mutate();
            }}
            noValidate
          >
            {editError && <FormAlert message={editError} />}
            <div>
              <label htmlFor="edit-quantity" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Quantity ({editing?.unit_code})
              </label>
              <Input
                id="edit-quantity"
                inputMode="decimal"
                value={editForm.quantity}
                onChange={(event) => setEditForm({ ...editForm, quantity: event.target.value })}
              />
            </div>
            <div>
              <label htmlFor="edit-grade" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Grade
              </label>
              <Input
                id="edit-grade"
                value={editForm.grade}
                onChange={(event) => setEditForm({ ...editForm, grade: event.target.value })}
              />
            </div>
            <div>
              <label htmlFor="edit-location" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Location
              </label>
              <Input
                id="edit-location"
                value={editForm.location_text}
                onChange={(event) => setEditForm({ ...editForm, location_text: event.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={editForm.is_available}
                onChange={(event) => setEditForm({ ...editForm, is_available: event.target.checked })}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Available for new exchanges
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={updateItem.isPending}>
                {updateItem.isPending ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Evidence upload dialog */}
      <Dialog open={Boolean(uploadItem)} onOpenChange={(open) => !open && setUploadItem(null)}>
        <DialogContent
          title="Attach assay report"
          description={uploadItem ? `${uploadItem.title} · stored privately, reviewed before use` : ''}
        >
          <div className="space-y-3">
            {uploadError && <FormAlert message={uploadError} />}
            <input
              type="file"
              accept=".txt,.pdf,.png,.jpg,.jpeg,text/plain,application/pdf,image/png,image/jpeg"
              onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
              aria-label="Assay report file"
              className="block w-full text-xs text-[var(--text-secondary)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--btn-primary-bg)] file:px-3 file:py-2 file:text-xs file:font-medium file:text-[var(--btn-primary-fg)]"
            />
            <p className="text-[11px] text-[var(--text-secondary)]">
              Text reports are extracted automatically and stay pending until an owner or admin reviews
              them. PDF and image OCR is not enabled in this environment.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setUploadItem(null)}>
                Cancel
              </Button>
              <Button variant="primary" disabled={!uploadFile || uploading} onClick={() => void uploadEvidence()}>
                {uploading ? 'Uploading…' : 'Upload report'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Archive confirmation */}
      <Dialog open={Boolean(confirmArchive)} onOpenChange={(open) => !open && setConfirmArchive(null)}>
        <DialogContent
          title="Archive inventory item?"
          description="The item is hidden from the marketplace. Reserved quantities in open exchanges are unaffected."
        >
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmArchive(null)}>
              Keep item
            </Button>
            <Button
              variant="primary"
              disabled={archiveItem.isPending}
              onClick={() => confirmArchive && archiveItem.mutate(confirmArchive)}
            >
              {archiveItem.isPending ? 'Archiving…' : 'Archive item'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
