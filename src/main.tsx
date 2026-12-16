import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {hasError: false, message: ''};

  static getDerivedStateFromError(err: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message:
        err instanceof Error ? err.message : 'An unexpected studio error occurred.',
    };
  }

  componentDidCatch(err: unknown): void {
    console.error('Unhandled UI error:', err);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#090812] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-[#262344] bg-[#141226] p-6 shadow-xl space-y-4 text-center">
            <h1 className="text-lg font-bold tracking-tight text-white">Something went wrong</h1>
            <p className="text-xs text-slate-400 break-words">
              {this.state.message || 'The workspace encountered a rendering error.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ui-btn-primary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer shadow-sm"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
