import React, { Component, ErrorInfo, ReactNode } from 'react';
import { SpotPopLogo } from '../brand/SpotPopLogo';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  copied: boolean;
}

export class RootErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      copied: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    console.error('[SPOTPOP RootErrorBoundary] Uncaught application error:', error, errorInfo);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  handleGoHome = (): void => {
    window.location.href = '/';
  };

  handleCopyDetails = (): void => {
    const errorDetails = `SPOTPOP Error Report:\nError: ${this.state.error?.message || 'Unknown error'}\nStack: ${this.state.error?.stack || 'No stack'}\nComponent Stack: ${this.state.errorInfo?.componentStack || 'No component stack'}`;
    navigator.clipboard.writeText(errorDetails).then(() => {
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 2500);
    }).catch(() => {});
  };

  handleTryRecover = (): void => {
    this.setState({ hasError: false, error: null, errorInfo: null, copied: false });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#090A0F] text-slate-100 font-sans select-none overflow-y-auto">
          {/* Subtle Ambient Glow */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-gradient-to-tr from-[#FF2E93]/20 via-[#9900FF]/15 to-[#00F0FF]/10 rounded-full blur-[100px] pointer-events-none" />

          {/* Glassmorphic Error Container */}
          <div className="relative w-full max-w-lg p-6 sm:p-8 rounded-3xl bg-[#0c0d14]/90 backdrop-blur-2xl border border-white/15 shadow-2xl shadow-black/80 flex flex-col items-center text-center">
            {/* Brand Logo */}
            <div className="mb-4">
              <SpotPopLogo variant="full" size={36} />
            </div>

            {/* Error Icon Badge */}
            <div className="w-16 h-16 mb-4 rounded-2xl bg-gradient-to-tr from-[#FF2E93]/20 to-rose-500/10 border border-[#FF2E93]/30 flex items-center justify-center text-2xl shadow-lg shadow-pink-500/20">
              ⚡
            </div>

            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white mb-2">
              Something popped out of place
            </h1>
            <p className="text-sm text-slate-400 mb-6 max-w-sm leading-relaxed">
              SPOTPOP encountered an unexpected visual glitch. Your canvas spots and data remain completely safe.
            </p>

            {/* Primary Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-3 w-full mb-5">
              <button
                type="button"
                onClick={this.handleReload}
                className="flex-1 min-w-[140px] px-5 py-3 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF007F] hover:from-[#FF45A2] hover:to-[#FF1493] text-white text-sm font-bold shadow-lg shadow-pink-500/30 hover:shadow-pink-500/50 active:scale-95 transition-all cursor-pointer"
              >
                🔄 Refresh Page
              </button>
              <button
                type="button"
                onClick={this.handleTryRecover}
                className="flex-1 min-w-[140px] px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white text-sm font-bold border border-white/15 active:scale-95 transition-all cursor-pointer"
              >
                ✨ Try Recovery
              </button>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-400 mb-4">
              <button
                type="button"
                onClick={this.handleGoHome}
                className="hover:text-white underline underline-offset-4 cursor-pointer transition-colors"
              >
                Return to Canvas Home
              </button>
              <span>•</span>
              <button
                type="button"
                onClick={this.handleCopyDetails}
                className="hover:text-cyan-300 underline underline-offset-4 cursor-pointer transition-colors"
              >
                {this.state.copied ? '✓ Copied Details!' : 'Copy Error Details'}
              </button>
            </div>

            {/* Collapsible Error Diagnostics */}
            {this.state.error && (
              <details className="w-full text-left mt-2 rounded-xl bg-black/50 border border-white/10 p-3 text-xs text-slate-400 group">
                <summary className="font-semibold text-slate-300 cursor-pointer hover:text-white select-none">
                  Technical Diagnostics ({this.state.error.name})
                </summary>
                <div className="mt-2 text-[11px] font-mono text-rose-300 break-words whitespace-pre-wrap max-h-36 overflow-y-auto bg-black/40 p-2 rounded-lg border border-white/5">
                  {this.state.error.message}
                  {this.state.error.stack ? `\n\n${this.state.error.stack}` : ''}
                </div>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
