-- Contrato compartilhado para busca de planos de ação no app e no WhatsApp.
-- Migração aditiva e compatível com o histórico legado.

ALTER TABLE public.planos_de_acao
  ADD COLUMN IF NOT EXISTS embedding_model text NOT NULL DEFAULT 'text-embedding-3-small',
  ADD COLUMN IF NOT EXISTS embedding_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS link_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS link_status text;

ALTER TABLE public.plano_chat_history
  ADD COLUMN IF NOT EXISTS request_id text,
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'app',
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS result_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS error_code text,
  ADD COLUMN IF NOT EXISTS latency_ms integer,
  ADD COLUMN IF NOT EXISTS embedding_model text,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

UPDATE public.plano_chat_history
SET request_id = COALESCE(request_id, id::text),
    channel = COALESCE(channel, 'app'),
    status = COALESCE(status, CASE WHEN error_message IS NULL THEN 'ok' ELSE 'error' END),
    expires_at = COALESCE(expires_at, created_at + interval '90 days')
WHERE request_id IS NULL OR status IS NULL OR expires_at IS NULL;

ALTER TABLE public.plano_chat_history
  ALTER COLUMN request_id SET NOT NULL,
  ALTER COLUMN status SET NOT NULL,
  ALTER COLUMN expires_at SET DEFAULT (now() + interval '90 days');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'plano_history_channel_check'
  ) THEN
    ALTER TABLE public.plano_chat_history
      ADD CONSTRAINT plano_history_channel_check CHECK (channel IN ('app', 'whatsapp'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'plano_history_status_check'
  ) THEN
    ALTER TABLE public.plano_chat_history
      ADD CONSTRAINT plano_history_status_check CHECK (status IN ('ok', 'no_match', 'error'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_plano_history_channel_request
  ON public.plano_chat_history (channel, request_id);
CREATE INDEX IF NOT EXISTS idx_plano_history_user_created
  ON public.plano_chat_history (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_plano_history_expires
  ON public.plano_chat_history (expires_at);

DROP POLICY IF EXISTS "Users can delete their own plano history" ON public.plano_chat_history;
CREATE POLICY "Users can delete their own plano history"
ON public.plano_chat_history FOR DELETE TO authenticated
USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.plano_search_metrics_daily (
  metric_date date NOT NULL,
  channel text NOT NULL CHECK (channel IN ('app', 'whatsapp')),
  searches integer NOT NULL DEFAULT 0,
  ok_count integer NOT NULL DEFAULT 0,
  no_match_count integer NOT NULL DEFAULT 0,
  error_count integer NOT NULL DEFAULT 0,
  total_latency_ms bigint NOT NULL DEFAULT 0,
  embedding_input_tokens bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (metric_date, channel)
);

ALTER TABLE public.plano_search_metrics_daily ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.record_plano_search_metric(
  p_channel text,
  p_status text,
  p_latency_ms integer,
  p_input_tokens integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_channel NOT IN ('app', 'whatsapp') OR p_status NOT IN ('ok', 'no_match', 'error') THEN
    RAISE EXCEPTION 'invalid plan search metric';
  END IF;
  INSERT INTO public.plano_search_metrics_daily (
    metric_date, channel, searches, ok_count, no_match_count, error_count,
    total_latency_ms, embedding_input_tokens
  ) VALUES (
    current_date, p_channel, 1,
    CASE WHEN p_status = 'ok' THEN 1 ELSE 0 END,
    CASE WHEN p_status = 'no_match' THEN 1 ELSE 0 END,
    CASE WHEN p_status = 'error' THEN 1 ELSE 0 END,
    GREATEST(COALESCE(p_latency_ms, 0), 0),
    GREATEST(COALESCE(p_input_tokens, 0), 0)
  )
  ON CONFLICT (metric_date, channel) DO UPDATE SET
    searches = public.plano_search_metrics_daily.searches + 1,
    ok_count = public.plano_search_metrics_daily.ok_count + EXCLUDED.ok_count,
    no_match_count = public.plano_search_metrics_daily.no_match_count + EXCLUDED.no_match_count,
    error_count = public.plano_search_metrics_daily.error_count + EXCLUDED.error_count,
    total_latency_ms = public.plano_search_metrics_daily.total_latency_ms + EXCLUDED.total_latency_ms,
    embedding_input_tokens = public.plano_search_metrics_daily.embedding_input_tokens + EXCLUDED.embedding_input_tokens,
    updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_expired_plano_search_history()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM public.plano_chat_history WHERE expires_at < now();
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.record_plano_search_metric(text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_expired_plano_search_history() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_plano_search_metric(text, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.purge_expired_plano_search_history() TO service_role;

CREATE OR REPLACE FUNCTION public.match_planos_de_acao(
  query_embedding vector(1536),
  match_threshold float,
  match_count int
)
RETURNS TABLE (id uuid, titulo text, resumo text, link text, similarity float)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT
    p.id,
    p.titulo,
    p.resumo,
    p.link,
    1 - (p.embedding OPERATOR(public.<=>) query_embedding) AS similarity
  FROM public.planos_de_acao p
  WHERE p.ativo = true
    AND NULLIF(btrim(p.titulo), '') IS NOT NULL
    AND p.link ~ '^https://'
    AND p.embedding IS NOT NULL
    AND 1 - (p.embedding OPERATOR(public.<=>) query_embedding) >= match_threshold
  ORDER BY p.embedding OPERATOR(public.<=>) query_embedding
  LIMIT LEAST(GREATEST(match_count, 1), 3);
$$;
