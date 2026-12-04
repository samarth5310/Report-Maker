-- VTU Report Generator — Private Storage Bucket & Folder-Scoped RLS Policies

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'report-assets',
  'report-assets',
  false,
  5242880,
  array['image/png', 'image/jpeg']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/png', 'image/jpeg'];

drop policy if exists "Users can read own files in report-assets" on storage.objects;
create policy "Users can read own files in report-assets"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'report-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can upload own files in report-assets" on storage.objects;
create policy "Users can upload own files in report-assets"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'report-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update own files in report-assets" on storage.objects;
create policy "Users can update own files in report-assets"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'report-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'report-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own files in report-assets" on storage.objects;
create policy "Users can delete own files in report-assets"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'report-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
