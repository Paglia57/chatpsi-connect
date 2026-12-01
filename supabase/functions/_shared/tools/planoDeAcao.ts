import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.55.0';
import { EMBED_MODEL, embedWithUsage } from '../llm/embeddings.ts';
import { formatPlanosForWhatsApp } from '../planos-acao/format-whatsapp.ts';
import { SupabasePlanSearchRepository } from '../planos-acao/supabase-repository.ts';
import { PlanSearchError, searchPlanosDeAcao } from '../planos-acao/search-planos.ts';

let client: ReturnType<typeof createClient> | null = null;

function db() {
  if (client) return client;
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Supabase não configurado');
  client = createClient(supabaseUrl, serviceRoleKey);
  return client;
}

export async function planoDeAcao(args: {
  user_query: string;
  user_id: string;
  request_id: string;
  nome_psicologo?: string;
}): Promise<string> {
  try {
    const outcome = await searchPlanosDeAcao({
      requestId: args.request_id,
      userId: args.user_id,
      channel: 'whatsapp',
      query: args.user_query,
    }, {
      repository: new SupabasePlanSearchRepository(db()),
      embeddingProvider: { model: EMBED_MODEL, embed: embedWithUsage },
      threshold: Number(Deno.env.get('PLANO_MATCH_THRESHOLD') ?? '0.35'),
    });
    return formatPlanosForWhatsApp(outcome, args.nome_psicologo);
  } catch (error) {
    if (error instanceof PlanSearchError) return error.message;
    console.error('planoDeAcao failed', error instanceof Error ? error.message : 'unknown');
    return 'Não consegui buscar os planos de ação agora. Tente novamente em alguns instantes.';
  }
}
