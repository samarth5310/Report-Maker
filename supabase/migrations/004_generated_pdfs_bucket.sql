-- VTU Report Generator — Phase 3 Private Bucket for Clean Generated PDFs

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'generated-pdfs',
  'generated-pdfs',
  false,
  26214400,
  array['application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = array['application/pdf'];

drop policy if exists "Users can read own PDFs in generated-pdfs" on storage.objects;
create policy "Users can read own PDFs in generated-pdfs"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'generated-pdfs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can upload own PDFs in generated-pdfs" on storage.objects;
create policy "Users can upload own PDFs in generated-pdfs"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'generated-pdfs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update own PDFs in generated-pdfs" on storage.objects;
create policy "Users can update own PDFs in generated-pdfs"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'generated-pdfs'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'generated-pdfs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own PDFs in generated-pdfs" on storage.objects;
create policy "Users can delete own PDFs in generated-pdfs"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'generated-pdfs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
