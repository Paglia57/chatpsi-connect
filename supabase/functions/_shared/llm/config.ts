// Configuração central do gateway de IA: seleção de backend, mapa persona→assistant,
// modelo default e parâmetros do modo sombra. Tudo via env (Supabase secrets), para
// trocar de backend ou ligar a sombra ser um "rollback de uma linha".

export type LlmBackend = "assistants" | "responses";

/** Assistants foi desligada em 26/08/2026. Toda configuração converge para Responses. */
export function resolveBackend(_value: string | undefined): LlmBackend {
  return "responses";
}

/** Backend ativo. Responses é obrigatório desde o desligamento da Assistants API. */
export function getBackend(): LlmBackend {
  return resolveBackend(Deno.env.get("LLM_BACKEND"));
}

/** Modelo de geração compartilhado por chat, evoluções e planejamento. */
export function defaultModel(): string {
  return Deno.env.get("LLM_DEFAULT_MODEL")?.trim() || "gpt-6-luna";
}

/** Mantém a geração sem raciocínio adicional, como no modelo anterior. */
export function chatModelOptions(model = defaultModel()) {
  return {
    model,
    ...(model === "gpt-6-luna" ? { reasoning_effort: "none" as const } : {}),
  };
}

/** Responses usa um campo diferente de Chat Completions para o raciocínio. */
export function responsesModelOptions(model = defaultModel()) {
  return {
    model,
    ...(model === "gpt-6-luna" ? { reasoning: { effort: "none" as const } } : {}),
  };
}

/**
 * Mapa persona (slug) → Assistant ID da OpenAI. Centraliza os IDs antes espalhados no
 * código. Usado pelo backend `assistants` para resolver o assistant a partir do slug,
 * e como referência da migração. O fluxo por paciente NÃO usa este mapa (assistant
 * dinâmico, passado via `assistantId`).
 */
export const PERSONA_ASSISTANT_MAP: Record<string, string> = {
  clinico_web: "asst_4sei53DAsGVYUhyZzp3BsLJZ",
  clinico_whatsapp: "asst_ghTrVWfzgh5vtW28qDs5MnRB",
  vendas: "asst_TjXksuG8kL3Gp6xLb1QIQALE",
  marketing: "asst_RmdTDmgUPmKNSoXoQ4FMHip1",
  plano_acao: "asst_esHKfSJcaMNF99QVrILGu6pW",
};

export function assistantIdForPersona(slug: string | undefined): string | undefined {
  if (!slug) return undefined;
  return PERSONA_ASSISTANT_MAP[slug];
}

/** Modo sombra ligado? (roda Responses em paralelo só para comparar, sem entregar). */
export function isShadow(): boolean {
  return (Deno.env.get("LLM_SHADOW") ?? "false").trim().toLowerCase() === "true";
}

/** Allowlist (CSV) de chaves de sombra — telefones/user_ids de teste. Vazio = ninguém. */
export function shadowAllowlist(): string[] {
  return (Deno.env.get("LLM_SHADOW_ALLOWLIST") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Decide se uma chamada entra no modo sombra, dado o shadowKey (telefone/user). */
export function shouldShadow(shadowKey: string | undefined): boolean {
  if (!isShadow()) return false;
  const list = shadowAllowlist();
  if (list.length === 0) return false; // sem allowlist => não sombrear ninguém (seguro)
  if (!shadowKey) return false;
  const digits = shadowKey.replace(/\D/g, "");
  return list.some((entry) => {
    const e = entry.replace(/\D/g, "");
    return entry === shadowKey || (e.length > 0 && e === digits);
  });
}
