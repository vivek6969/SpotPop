import React, { useState, useEffect } from 'react';
import { User } from '../../types';
import { api } from '../../services/api';
import { HelpCircle, Bug, AlertTriangle, CreditCard, MessageSquare, Check, X, Shield, Send } from 'lucide-react';

interface HelpReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: User | null;
  initialSpotId?: string | null;
  initialCategory?: 'bug' | 'help' | 'inappropriate' | 'payment' | 'other';
}

const ISSUE_CATEGORIES = [
  { id: 'bug', label: 'Bug / Problem', icon: Bug, color: 'text-amber-400' },
  { id: 'help', label: 'Help & Support', icon: HelpCircle, color: 'text-cyan-400' },
  { id: 'inappropriate', label: 'Report Content', icon: AlertTriangle, color: 'text-rose-400' },
  { id: 'payment', label: 'Payment / Account', icon: CreditCard, color: 'text-emerald-400' },
  { id: 'other', label: 'Other / Feedback', icon: MessageSquare, color: 'text-purple-400' },
];

export const HelpReportModal: React.FC<HelpReportModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  initialSpotId,
  initialCategory = 'bug',
}) => {
  const [category, setCategory] = useState<string>(initialCategory);
  const [details, setDetails] = useState('');
  const [reporterEmail, setReporterEmail] = useState(currentUser?.email || '');
  const [spotId, setSpotId] = useState(initialSpotId || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCategory(initialCategory);
      setSpotId(initialSpotId || '');
      setReporterEmail(currentUser?.email || '');
      setSubmittedId(null);
      setError(null);
    }
  }, [isOpen, initialCategory, initialSpotId, currentUser?.email]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!details.trim()) {
      setError('Please tell us what issue you are experiencing.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const res = await api.submitReport({
        spotId: spotId.trim() || 'General',
        reason: category,
        type: category,
        details: details.trim(),
        reporterEmail: reporterEmail.trim() || currentUser?.email || undefined,
        reporterUsername: currentUser?.username || undefined,
      });

      setSubmittedId(res.report?.id || 'submitted');
      window.dispatchEvent(new CustomEvent('spotpop:refresh'));
    } catch (err: any) {
      setError(err.message || 'Failed to submit your issue. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setSubmittedId(null);
    setDetails('');
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in"
      onClick={handleResetAndClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Help and Report Issue"
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#0f111a]/95 border border-white/10 rounded-[28px] shadow-[0_25px_70px_rgba(0,0,0,0.85)] backdrop-blur-2xl text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#FF2E93] to-purple-600 flex items-center justify-center text-white shadow-md shadow-pink-500/15 shrink-0">
              <Shield size={20} className="fill-white/20" />
            </div>
            <div>
              <h3 className="font-outfit font-bold text-base sm:text-lg text-white">Help & Report Issue</h3>
              <p className="text-xs text-slate-400">Tell us what's going on. Our admin team will assist you.</p>
            </div>
          </div>
          <button
            onClick={handleResetAndClose}
            className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {submittedId ? (
            <div className="py-8 text-center space-y-4 animate-fade-in">
              <div className="w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto text-2xl shadow-lg shadow-emerald-500/10">
                <Check size={28} />
              </div>
              <div>
                <h4 className="font-outfit font-bold text-lg text-white">Issue Reported Successfully!</h4>
                <p className="text-xs text-slate-300 mt-1 max-w-sm mx-auto">
                  Your ticket has been delivered to the SpotPop Admin Team. We will review and address it promptly.
                </p>
                {submittedId !== 'submitted' && (
                  <span className="inline-block mt-3 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs text-slate-400 font-mono">
                    Ticket ID: {submittedId}
                  </span>
                )}
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-6 py-2 rounded-full bg-gradient-to-r from-[#FF2E93] to-purple-600 hover:from-[#FF007F] hover:to-purple-500 text-white font-bold text-xs shadow-md transition-all cursor-pointer active:scale-95"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <span>⚠️</span>
                  <span>{error}</span>
                </div>
              )}

              {/* Issue Category Chips */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-2">Issue Category</label>
                <div className="flex flex-wrap gap-2">
                  {ISSUE_CATEGORIES.map((cat) => {
                    const Icon = cat.icon;
                    const isSelected = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`h-9 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'border-[#FF2E93] bg-[#FF2E93]/20 text-white shadow-sm shadow-pink-500/10'
                            : 'border-white/10 bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <Icon size={14} className={isSelected ? 'text-[#FF2E93]' : cat.color} />
                        <span>{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Help & Issue Input */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  Describe the Issue <span className="text-rose-400">*</span>
                </label>
                <textarea
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Explain what happened, what went wrong, or what you need help with..."
                  rows={4}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl p-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF2E93] transition-colors resize-none"
                />
              </div>

              {/* Contact Email & Spot ID Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Your Contact Email {currentUser ? '(from account)' : '(optional)'}
                  </label>
                  <input
                    type="email"
                    value={reporterEmail}
                    onChange={(e) => setReporterEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF2E93] transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Related Spot ID (optional)
                  </label>
                  <input
                    type="text"
                    value={spotId}
                    onChange={(e) => setSpotId(e.target.value)}
                    placeholder="e.g. sp_123 or leave blank"
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF2E93] transition-colors font-mono"
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-4 py-2 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300 hover:text-white transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !details.trim()}
                  className="px-5 py-2 rounded-full bg-gradient-to-r from-[#FF2E93] to-purple-600 hover:from-[#FF007F] hover:to-purple-500 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-pink-500/20 transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <Send size={13} />
                      <span>Submit Issue</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
