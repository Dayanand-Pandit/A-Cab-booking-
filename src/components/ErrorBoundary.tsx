import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed.error && parsed.operationType) {
        readable = `${parsed.error} (${parsed.operationType} on ${parsed.path ?? 'database'})`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-[#E2E2E6] p-8">
            <p className="font-mono text-xs uppercase tracking-wider text-[#D92D20] mb-3">
              Dispatch Error
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-[#111113] mb-3">
              Unable to complete this request
            </h1>
            <p className="text-sm text-[#5A5A64] mb-6 leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-5 py-2.5 bg-[#111113] text-white text-sm font-medium hover:bg-[#2a2a2e] transition-colors cursor-pointer"
            >
              Reload Metroline
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
