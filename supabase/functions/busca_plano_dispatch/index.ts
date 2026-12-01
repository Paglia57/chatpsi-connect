import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.55.0';
import { z } from 'https://esm.sh/zod@3.25.76';
import { EMBED_MODEL, embedWithUsage } from '../_shared/llm/embeddings.ts';
import { SupabasePlanSearchRepository } from '../_shared/planos-acao/supabase-repository.ts';
import { PlanSearchError, searchPlanosDeAcao } from '../_shared/planos-acao/search-planos.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const requestSchema = z.object({
  request_id: z.string().uuid(),
  input_text: z.string().min(2).max(1000),
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function problem(status: number, code: string, detail: string, requestId?: string): Response {
  return new Response(JSON.stringify({
    type: `https://app.chatpsi.com.br/problems/${code}`,
    title: code,
    status,
    detail,
    ...(requestId ? { request_id: requestId } : {}),
  }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/problem+json; charset=utf-8' },
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return problem(405, 'method_not_allowed', 'Use POST para realizar a busca.');

  let requestId: string | undefined;
  try {
    const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return problem(400, 'invalid_input', 'Informe request_id válido e um tema de 2 a 1000 caracteres.');
    }
    requestId = parsed.data.request_id;

    const authHeader = req.headers.get('authorization') ?? '';
    const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!jwt) return problem(401, 'unauthorized', 'Usuário não autenticado.', requestId);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return problem(500, 'server_misconfigured', 'Serviço temporariamente indisponível.', requestId);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser(jwt);
    if (authError || !user) return problem(401, 'unauthorized', 'Usuário não autenticado.', requestId);

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: profile, error: profileError } = await adminClient
      .from('profiles')
      .select('subscription_active')
      .eq('user_id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile?.subscription_active) {
      return problem(403, 'subscription_required', 'Esta ferramenta está disponível para assinantes ativos.', requestId);
    }

    const outcome = await searchPlanosDeAcao({
      requestId,
      userId: user.id,
      channel: 'app',
      query: parsed.data.input_text,
    }, {
      repository: new SupabasePlanSearchRepository(adminClient),
      embeddingProvider: { model: EMBED_MODEL, embed: embedWithUsage },
      threshold: Number(Deno.env.get('PLANO_MATCH_THRESHOLD') ?? '0.35'),
    });

    return json({
      request_id: outcome.request_id,
      status: outcome.status,
      results: outcome.results,
      ...(outcome.message ? { message: outcome.message } : {}),
    });
  } catch (error) {
    if (error instanceof PlanSearchError) {
      return problem(error.status, error.code, error.message, requestId);
    }
    console.error('busca_plano_dispatch failed', {
      request_id: requestId,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return problem(500, 'internal_error', 'Não foi possível buscar os planos de ação agora.', requestId);
  }
});
