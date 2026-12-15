import { Component, type ReactNode } from 'react';

/** Catches render errors so one broken view never blanks the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error('Unhandled UI error', error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas p-6 text-center">
        <h1 className="text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2 max-w-md text-[14px] text-ink-muted">{this.state.error.message}</p>
        <div className="mt-6 flex gap-2">
          <button onClick={() => window.location.reload()} className="rounded-lg bg-ink px-4 py-2 text-[14px] font-medium text-white">Reload page</button>
          <a href="/" className="rounded-lg border border-line-strong bg-white px-4 py-2 text-[14px] font-medium">Back to home</a>
        </div>
      </div>
    );
  }
}
