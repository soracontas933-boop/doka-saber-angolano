-- Permite actualizar o mesmo vídeo sem criar duplicados.
create unique index if not exists courses_youtube_video_id_uidx
  on public.courses(youtube_video_id)
  where youtube_video_id is not null;

-- Agenda a sincronização diariamente às 02:15 UTC.
-- A função é idempotente: vídeos já existentes são actualizados.
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'doka-youtube-courses-daily') then
    perform cron.unschedule('doka-youtube-courses-daily');
  end if;
end $$;

select cron.schedule(
  'doka-youtube-courses-daily',
  '15 2 * * *',
  $$
    select net.http_post(
      url := 'https://ocvzyaudtjtntkcttgsw.supabase.co/functions/v1/youtube-course-sync',
      headers := '{"Content-Type":"application/json"}'::jsonb,
      body := '{"limit":50}'::jsonb
    );
  $$
);
