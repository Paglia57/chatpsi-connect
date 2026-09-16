import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

const server = await createServer({
  appType: 'custom',
  server: { middlewareMode: true },
});

try {
  const { default: StepCelebration } = await server.ssrLoadModule(
    '/src/components/onboarding/StepCelebration.tsx',
  );

  const renderCelebration = (evolutionContent) => renderToString(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(StepCelebration, {
        evolutionContent,
        onFinish: () => undefined,
      }),
    ),
  );

  const validHtml = renderCelebration(
    'EVOLUÇÃO CLÍNICA\nPaciente: A.B.\nTexto da evolução.',
  );
  assert.match(validHtml, /Evolução clínica gerada com sucesso/);
  assert.match(validHtml, /Texto da evolução/);

  const unexpectedHtml = renderCelebration({ unexpected: true });
  assert.match(unexpectedHtml, /Evolução clínica gerada com sucesso/);

  console.log('Tela final do onboarding renderizada com conteúdo válido e inesperado.');
} finally {
  await server.close();
}
