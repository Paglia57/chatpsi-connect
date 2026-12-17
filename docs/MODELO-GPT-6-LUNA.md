# Modelo de geração: GPT-6 Luna

Alteração de 2026-12-17, a pedido do responsável pelo ChatPsi.

O padrão central passa a ser `gpt-6-luna` para chat no app e WhatsApp,
marketing, geração e refino de evoluções, planejamento de sessões e resumos.
As evoluções avulsas e o refino agora também respeitam `LLM_DEFAULT_MODEL`.

O raciocínio fica em `none` para manter o perfil de geração sem raciocínio
adicional do GPT-4.1 mini. O campo é `reasoning.effort` em Responses e
`reasoning_effort` em Chat Completions. Um override para outro modelo não recebe
esses campos automaticamente, preservando a compatibilidade de rollback.

Prompts, personas, ferramentas e formatos de resposta permanecem iguais.
A busca vetorial continua em `text-embedding-3-small`, a transcrição em
`whisper-1`, a leitura de imagens em `gpt-4o-mini` e a pesquisa de artigos em `sonar`.
As referências históricas ao GPT-4.1 mini em migrações e no ramo Assistants
inativo não controlam a seleção atual do modelo.

## Publicação pelo responsável

O push no GitHub não muda os secrets nem publica sozinho as Edge Functions.
Em consulta somente leitura em 2026-12-17, o hash do secret de produção
`LLM_DEFAULT_MODEL` corresponde a `gpt-4.1-mini`. Portanto, apenas publicar o
frontend no Lovable não conclui esta troca.

1. Publicar, a partir deste commit, as funções `dispatch-message`,
   `marketing_ai_dispatch`, `generate-evolution`, `improve-evolution`,
   `plan-session`, `planos-acao-admin` e `whatsapp-webhook` no projeto Supabase do ChatPsi.
2. Nos secrets das Edge Functions desse projeto, definir
   `LLM_DEFAULT_MODEL=gpt-6-luna`. Esse valor prevalece sobre o default do código.
3. Validar com dados fictícios: conversa no app e WhatsApp, evolução avulsa e
   vinculada a paciente, refino e planejamento. Conferir resposta não vazia,
   títulos esperados, streaming, chamadas de ferramentas e tempo de resposta.

Rollback do modelo: definir `LLM_DEFAULT_MODEL=gpt-4.1-mini`.
Não retornar ao backend Assistants.

## Validação local

`npm test` inclui testes do contrato do gateway: modelo, override, campos de
raciocínio por endpoint, continuidade após ferramenta e streaming. São testes
com provedor simulado; não comprovam acesso ao modelo na conta nem qualidade
clínica. A chave OpenAI não está disponível localmente; a API de gerenciamento
do Supabase retorna somente seu hash, que não permite fazer uma inferência real.

Referência: [GPT-6 Luna na API da OpenAI](https://developers.openai.com/api/docs/models/gpt-6-luna).

Verificações em 2026-12-17: `npm test` aprovado (12 testes Node e verificação de
onboarding), `tsc --noEmit` e typecheck estrito dos módulos LLM aprovados, build
aprovado. O lint dos arquivos tocados encontra 15 erros já presentes no HEAD
anterior, sem novos apontamentos; isso foi conferido comparando os diagnósticos.
