import React from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';

export interface AppErrorBoundaryProps {
  children: React.ReactNode;
  boundaryName?: string;
  variant?: 'root' | 'section';
  resetKeys?: unknown[];
  onReset?: () => void;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  componentStack: string;
  occurredAt: string;
  detailsExpanded: boolean;
  copied: boolean;
}

function areResetKeysEqual(prevKeys?: unknown[], nextKeys?: unknown[]): boolean {
  if (prevKeys === nextKeys) return true;
  if (!prevKeys || !nextKeys || prevKeys.length !== nextKeys.length) return false;
  for (let i = 0; i < prevKeys.length; i += 1) {
    if (!Object.is(prevKeys[i], nextKeys[i])) return false;
  }
  return true;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      componentStack: '',
      occurredAt: '',
      detailsExpanded: false,
      copied: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return {
      hasError: true,
      error,
      occurredAt: new Date().toISOString(),
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const scope = this.props.boundaryName || 'Uygulama';
    const stackText = errorInfo?.componentStack || '';
    this.setState({ componentStack: stackText });
    console.error(`[Mahfaza/ErrorBoundary:${scope}]`, {
      name: error.name,
      message: error.message,
      stack: error.stack,
      componentStack: stackText,
      timestamp: new Date().toISOString(),
    });
  }

  componentDidUpdate(prevProps: AppErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      !areResetKeysEqual(prevProps.resetKeys, this.props.resetKeys)
    ) {
      this.resetBoundary();
    }
  }

  resetBoundary = () => {
    this.props.onReset?.();
    this.setState({
      hasError: false,
      error: null,
      componentStack: '',
      occurredAt: '',
      detailsExpanded: false,
      copied: false,
    });
  };

  buildDiagnosticReport = (): string => {
    const scope = this.props.boundaryName || 'Uygulama';
    const err = this.state.error;
    const url = typeof window !== 'undefined' ? window.location.pathname : '';
    return [
      `Alan: ${scope}`,
      `Zaman: ${this.state.occurredAt || new Date().toISOString()}`,
      `Yol: ${url}`,
      `Hata: ${err?.name || 'Error'}: ${err?.message || 'Bilinmeyen hata'}`,
      err?.stack ? `\nYığın İzi:\n${err.stack.slice(0, 2000)}` : '',
      this.state.componentStack
        ? `\nBileşen Yığını:\n${this.state.componentStack.slice(0, 1500)}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  handleCopyDiagnostics = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(this.buildDiagnosticReport());
        this.setState({ copied: true });
        setTimeout(() => {
          this.setState({ copied: false });
        }, 2000);
      }
    } catch {
      this.setState({ detailsExpanded: true });
    }
  };

  handleReloadPage = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isRoot = (this.props.variant || 'section') === 'root';
    const scope = this.props.boundaryName || 'Modül';
    const errMessage = this.state.error?.message || 'Beklenmeyen bir çalışma zamanı hatası oluştu.';

    return (
      <div
        role="alert"
        className={
          isRoot
            ? 'min-h-screen bg-[#F9FAFB] text-[#111827] flex items-center justify-center p-4 sm:p-6'
            : 'w-full max-w-2xl mx-auto my-6'
        }
      >
        <div className="w-full max-w-xl bg-white rounded-2xl border border-[#E5E7EB] shadow-sm p-6 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F766E]">
                {scope} · Hata Koruması
              </p>
              <h2 className="text-base sm:text-lg font-bold text-[#111827] mt-0.5">
                Bu bölüm yüklenirken beklenmeyen bir hata oluştu
              </h2>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Verileriniz korunmaktadır. Bölümü yeniden deneyebilir, sayfayı yenileyebilir veya
                aşağıdaki tanılama özetini kopyalayabilirsiniz.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] px-3.5 py-2.5 text-xs text-[#111827] font-mono break-words">
            {errMessage}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={this.resetBoundary}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5F58] text-white text-xs font-semibold transition"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Tekrar Dene</span>
            </button>

            <button
              type="button"
              onClick={this.handleReloadPage}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:bg-[#F3F4F6] text-[#111827] text-xs font-semibold transition"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Sayfayı Yenile</span>
            </button>

            <button
              type="button"
              onClick={() => void this.handleCopyDiagnostics()}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:bg-[#F3F4F6] text-[#374151] text-xs font-semibold transition"
            >
              {this.state.copied ? (
                <>
                  <Check className="w-4 h-4 text-[#0F766E]" />
                  <span className="text-[#0F766E]">Rapor Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Tanılama Raporunu Kopyala</span>
                </>
              )}
            </button>
          </div>

          <div className="border-t border-[#E5E7EB] pt-3">
            <button
              type="button"
              onClick={() =>
                this.setState((prev) => ({ detailsExpanded: !prev.detailsExpanded }))
              }
              className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B7280] hover:text-[#111827] transition"
            >
              {this.state.detailsExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
              <span>Teknik Tanılama Ayrıntıları</span>
            </button>

            {this.state.detailsExpanded && (
              <pre className="mt-2 p-3 rounded-xl bg-[#111827] text-[#F9FAFB] text-[11px] leading-relaxed overflow-x-auto max-h-60 whitespace-pre-wrap break-words font-mono">
                {this.buildDiagnosticReport()}
              </pre>
            )}
          </div>
        </div>
      </div>
    );
  }
}
