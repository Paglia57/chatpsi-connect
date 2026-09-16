import { useState, useRef, useEffect } from "react";
import EvolutionInput from "@/components/evolution/EvolutionInput";
import EvolutionOutput from "@/components/evolution/EvolutionOutput";
import EvolutionImprovementChat from "@/components/evolution/EvolutionImprovementChat";
import AppBreadcrumb from "@/components/ui/AppBreadcrumb";
import FirstTimeGuide from "@/components/ui/FirstTimeGuide";
import TrialLimitBanner from "@/components/ui/TrialLimitBanner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useTrialLimit } from "@/hooks/useTrialLimit";
import { useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import { FileText } from "lucide-react";

interface EvolutionGenerateData {
  approach: string;
  patient_initials: string;
  session_number: number | null;
  session_duration: string;
  session_type: string;
  input_type: "audio" | "text";
  input_content: string;
  audio_file?: File;
  patient_id?: string;
  plan_id?: string;
}

export default function EvolutionPage() {
  const { user, profile, refreshProfile } = useAuth();
  const { tourActive } = (useOutletContext<{ tourActive?: boolean }>() || {});
  const [guideDismissed, setGuideDismissed] = useState(false);
  const [evolutionContent, setEvolutionContent] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const lastParamsRef = useRef<EvolutionGenerateData | null>(null);
  const improveChatRef = useRef<HTMLDivElement>(null);
  const hasAutoScrolledRef = useRef(false);
  const trial = useTrialLimit("evolutions", 2);

  useEffect(() => {
    if (!evolutionContent) {
      hasAutoScrolledRef.current = false;
      return;
    }
    if (isGenerating || hasAutoScrolledRef.current) return;
    hasAutoScrolledRef.current = true;
    requestAnimationFrame(() => {
      improveChatRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [evolutionContent, isGenerating]);

  const scrollToImprove = () => {
    improveChatRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleGenerate = async (data: EvolutionGenerateData) => {
    if (!user) return;
    setIsGenerating(true);
    setEvolutionContent("");
    lastParamsRef.current = data;

    try {
      const inputContent = data.input_content;

      // Conexão com o planejamento: se o psicólogo optou por partir do plano, envia o contexto.
      let planContext: string | null = null;
      if (data.plan_id) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: plan } = await (supabase as any)
          .from("session_plans").select("objetivo, roteiro, tecnicas").eq("id", data.plan_id).maybeSingle();
        if (plan) planContext = `Objetivo: ${plan.objetivo ?? ""}\nRoteiro: ${plan.roteiro ?? ""}\nTécnicas: ${plan.tecnicas ?? ""}`;
      }
      let audioBase64: string | null = null;
      let audioFilename: string | null = null;

      if (data.input_type === "audio" && data.audio_file) {
        const arrayBuffer = await data.audio_file.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        audioBase64 = btoa(binary);
        audioFilename = data.audio_file.name;
      }

      const session = await supabase.auth.getSession();
      const token = session.data.session?.access_token;
      if (!token) throw new Error("Sessão expirada");

      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-evolution`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            input_type: data.input_type,
            input_content: inputContent,
            approach: data.approach,
            patient_initials: data.patient_initials,
            session_number: data.session_number,
            session_duration: data.session_duration,
            session_type: data.session_type,
            audio_base64: audioBase64,
            audio_filename: audioFilename,
            patient_id: data.patient_id || null,
            plan_context: planContext,
          }),
        }
      );

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: "Erro desconhecido" }));
        throw new Error(err.error || `Erro ${resp.status}`);
      }

      if (!resp.body) throw new Error("Sem resposta do servidor");

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIdx: number;
        while ((newlineIdx = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, newlineIdx);
          buffer = buffer.slice(newlineIdx + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") break;
          try {
            const parsed = JSON.parse(jsonStr);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              fullText += delta;
              setEvolutionContent(fullText);
            }
          } catch {
            buffer = line + "\n" + buffer;
            break;
          }
        }
      }

      if (buffer.trim()) {
        for (const raw of buffer.split("\n")) {
          if (!raw || !raw.startsWith("data: ")) continue;
          const j = raw.slice(6).trim();
          if (j === "[DONE]") continue;
          try {
            const p = JSON.parse(j);
            const c = p.choices?.[0]?.delta?.content;
            if (c) {
              fullText += c;
              setEvolutionContent(fullText);
            }
          } catch {
            // Ignore an incomplete final SSE chunk.
          }
        }
      }

      if (!fullText.trim()) {
        throw new Error("A geração terminou sem conteúdo");
      }
    } catch (err: unknown) {
      console.error(err);
      toast.error("Não foi possível gerar a evolução. Verifique sua conexão e tente novamente.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRegenerate = () => {
    if (lastParamsRef.current) {
      handleGenerate(lastParamsRef.current);
    }
  };

  const handleSave = async (content: string) => {
    if (!user || !lastParamsRef.current) return;
    setIsSaving(true);
    try {
      const params = lastParamsRef.current;
      const { data: inserted, error } = await supabase.from("evolutions").insert({
        user_id: user.id,
        patient_initials: params.patient_initials,
        session_number: params.session_number,
        session_duration: params.session_duration,
        session_type: params.session_type,
        approach: params.approach,
        input_type: params.input_type,
        input_content: params.input_content,
        output_content: content,
        patient_id: params.patient_id || null,
      }).select("id").single();
      if (error) throw error;
      // Marca o plano de sessão como usado, ligando à evolução criada.
      if (params.plan_id && inserted?.id) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any).from("session_plans")
          .update({ status: "usado", used_in_evolution_id: inserted.id, atualizado_em: new Date().toISOString() })
          .eq("id", params.plan_id);
      }
      toast.success("Evolução salva no prontuário!");
      trial.refetch();
    } catch {
      toast.error("Não foi possível salvar a evolução. Tente novamente em alguns instantes.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6" data-tour="page-evolution">
      <AppBreadcrumb items={[
        { label: "Clínica", href: "/app/evolucao" },
        { label: "Evolução", href: "/app/evolucao" },
        { label: "Nova Evolução Clínica" },
      ]} />
      {!trial.isSubscribed && (
        <TrialLimitBanner
          usageCount={trial.usageCount}
          limit={trial.limit}
          hasReachedLimit={trial.hasReachedLimit}
          featureLabel="evoluções"
          isLoading={trial.isLoading}
        />
      )}
      {!guideDismissed && (!profile?.seen_guides?.evolution || tourActive) ? (
        <FirstTimeGuide
          guideKey="evolution"
          icon={<FileText className="h-8 w-8 text-primary" />}
          title="Evolução Clínica com IA"
          description="Gere evoluções estruturadas a partir de texto ou áudio das suas sessões."
          tips={[
            "Envie anotações em texto ou grave/envie áudio da sessão",
            "Selecione o paciente para contextualizar a evolução automaticamente",
            "O texto gerado é editável — ajuste antes de salvar",
          ]}
          examples={[
            "Sessão de TCC com foco em reestruturação cognitiva",
            "Paciente relatou melhora nos sintomas de ansiedade",
            "Trabalhamos técnicas de regulação emocional",
          ]}
          ctaText="Iniciar primeira evolução"
          onDismiss={async () => {
            setGuideDismissed(true);
            if (user && !tourActive) {
              const current = profile?.seen_guides || {};
              await supabase.from('profiles').update({ seen_guides: { ...current, evolution: true } }).eq('user_id', user.id);
              await refreshProfile();
            }
          }}
          onExampleClick={(text) => {
            setGuideDismissed(true);
            if (user && !tourActive) {
              const current = profile?.seen_guides || {};
              supabase.from('profiles').update({ seen_guides: { ...current, evolution: true } }).eq('user_id', user.id).then(() => refreshProfile());
            }
          }}
        />
      ) : (
        <EvolutionInput onGenerate={handleGenerate} isLoading={isGenerating} trialReached={trial.hasReachedLimit} />
      )}
      {(evolutionContent || isGenerating) && (
        <EvolutionOutput
          content={evolutionContent}
          isLoading={isGenerating}
          onRegenerate={handleRegenerate}
          onSave={handleSave}
          isSaving={isSaving}
          onRequestImprove={scrollToImprove}
        />
      )}
      {evolutionContent && !isGenerating && (
        <div ref={improveChatRef} className="scroll-mt-4">
          <EvolutionImprovementChat
            evolutionContent={evolutionContent}
            onContentUpdate={setEvolutionContent}
          />
        </div>
      )}
    </div>
  );
}
