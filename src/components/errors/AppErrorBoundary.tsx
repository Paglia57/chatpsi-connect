import { Component, type ErrorInfo, type ReactNode } from 'react';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

export default class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Do not include form values or clinical content in diagnostics.
    console.error('Falha inesperada ao renderizar o ChatPsi.', {
      name: error.name,
      message: error.message,
      componentStack: info.componentStack,
      path: window.location.pathname,
    });
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main
        className="min-h-screen bg-background px-4 py-10 flex items-center justify-center"
        role="alert"
        aria-live="assertive"
      >
        <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <img src="/logo.png" alt="ChatPsi" className="h-10 w-auto mx-auto mb-6" />
          <h1 className="text-xl font-semibold text-foreground">
            Não foi possível mostrar esta tela
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Seus dados já salvos continuam disponíveis. Atualize a página ou volte ao painel para continuar.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              onClick={() => window.location.reload()}
            >
              Atualizar página
            </button>
            <button
              type="button"
              className="inline-flex h-10 items-center justify-center rounded-md border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              onClick={() => window.location.assign('/app')}
            >
              Voltar ao painel
            </button>
          </div>
        </section>
      </main>
    );
  }
}
