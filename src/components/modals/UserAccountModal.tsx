import React, { useState, useEffect } from 'react';
import { User, Spot } from '../../types';
import { api } from '../../services/api';
import { SpotPopLogo } from '../brand/SpotPopLogo';
import { validateInstagramUsername } from '../../utils/instagramUsername';
import { ConfirmModal } from '../common/ConfirmModal';
import { AppIcon } from '../common/AppIcon';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import {
  Users,
  UserCheck,
  Lock,
  ArrowUpRight,
  Plus,
  Crosshair,
  Pencil,
  Trash2,
  LogOut,
  AlertTriangle,
  Eye,
  FileText,
  Mic,
  Flag,
  HelpCircle,
  Zap,
} from 'lucide-react';

const TEST_ACCOUNTS = [
  { username: 'user1', label: 'User 1', role: 'Explorer', icon: '👤', color: 'from-pink-500 to-rose-500' },
  { username: 'user2', label: 'User 2', role: 'Creator', icon: '🎨', color: 'from-purple-500 to-indigo-500' },
  { username: 'user3', label: 'User 3', role: 'Curator', icon: '🎵', color: 'from-cyan-500 to-blue-500' },
  { username: 'user4', label: 'User 4', role: 'Collector', icon: '📸', color: 'from-emerald-500 to-teal-500' },
  { username: 'user5', label: 'User 5', role: 'Designer', icon: '✨', color: 'from-amber-500 to-orange-500' },
];

interface UserAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  allSpots: Spot[];
  noticeMessage?: string | null;
  onLoginSuccess: (user: User, token: string, rememberMe?: boolean) => void;
  onLogout: () => void;
  onSelectSpot: (spot: Spot) => void;
  onEditSpot?: (spot: Spot) => void;
  onDeleteSpot?: (spot: Spot) => void;
  onStartCreate?: () => void;
  onOpenCreatorProfile?: (username: string) => void;
  onAccountDeleted?: (deletedSpotIds: string[]) => void;
  onOpenHelpReport?: () => void;
  onOpenPolicy?: (tab: 'terms' | 'privacy' | 'refund' | 'content') => void;
}

export const UserAccountModal: React.FC<UserAccountModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  allSpots,
  noticeMessage,
  onLoginSuccess,
  onLogout,
  onSelectSpot,
  onEditSpot,
  onDeleteSpot,
  onStartCreate,
  onOpenCreatorProfile,
  onAccountDeleted,
  onOpenHelpReport,
  onOpenPolicy,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Register fields
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [regUsernameCheck, setRegUsernameCheck] = useState<{
    checking: boolean;
    available: boolean | null;
    error: string | null;
  }>({ checking: false, available: null, error: null });

  // Debounced check for registration username
  useEffect(() => {
    if (!username) {
      setRegUsernameCheck({ checking: false, available: null, error: null });
      return;
    }

    const val = validateInstagramUsername(username);
    if (!val.isValid) {
      setRegUsernameCheck({ checking: false, available: false, error: val.error || null });
      return;
    }

    setRegUsernameCheck({ checking: true, available: null, error: null });
    const timer = setTimeout(async () => {
      try {
        const res = await api.checkUsername(username);
        setRegUsernameCheck({
          checking: false,
          available: res.available,
          error: res.error || null,
        });
      } catch {
        setRegUsernameCheck({ checking: false, available: null, error: null });
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [username]);

  // Social & Follow stats
  const [networkModalType, setNetworkModalType] = useState<'followers' | 'following' | null>(null);
  const [networkUsers, setNetworkUsers] = useState<Array<{ id: string; username: string; displayName: string; avatarUrl?: string }>>([]);
  const [networkLoading, setNetworkLoading] = useState(false);
  const [networkCounts, setNetworkCounts] = useState<{ followers: number; following: number }>({ followers: 0, following: 0 });
  const [isPrivateAccount, setIsPrivateAccount] = useState<boolean>(Boolean(currentUser?.isPrivate));

  const handleTogglePrivacy = async () => {
    if (!currentUser?.username) return;
    const nextVal = !isPrivateAccount;
    setIsPrivateAccount(nextVal);
    try {
      await api.updateAccountPrivacy(currentUser.username, nextVal);
    } catch {
      setIsPrivateAccount(!nextVal);
    }
  };

  useEffect(() => {
    if (!currentUser?.username) return;
    api.getUserNetwork(currentUser.username)
      .then(res => {
        setNetworkCounts({ followers: res.followersCount || 0, following: res.followingCount || 0 });
      })
      .catch(() => { });
  }, [currentUser?.username]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Deletion confirmation dialog
  const [spotToDelete, setSpotToDelete] = useState<Spot | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showDeleteAccountConfirm, setShowDeleteAccountConfirm] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const handleDeleteAccount = async () => {
    setIsDeletingAccount(true);
    try {
      const res = await api.deleteMyAccount();
      const deletedIds = res?.deletedSpotIds || [];
      setShowDeleteAccountConfirm(false);
      if (onAccountDeleted) {
        onAccountDeleted(deletedIds);
      } else {
        onLogout();
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to delete account');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(email, password);
      if (rememberMe) {
        localStorage.setItem('spotpop_token', res.token);
        sessionStorage.removeItem('spotpop_token');
      } else {
        sessionStorage.setItem('spotpop_token', res.token);
        localStorage.removeItem('spotpop_token');
      }
      onLoginSuccess(res.user, res.token, rememberMe);
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemoLogin = async (demoEmail: string) => {
    setError(null);
    setEmail(demoEmail);
    setPassword('demo123');
    setLoading(true);
    try {
      const res = await api.login(demoEmail, 'demo123');
      if (rememberMe) {
        localStorage.setItem('spotpop_token', res.token);
      } else {
        sessionStorage.setItem('spotpop_token', res.token);
      }
      onLoginSuccess(res.user, res.token, rememberMe);
    } catch (err: any) {
      setError(err.message || 'Quick demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleInstantLogin = async (targetUsername: string) => {
    setError(null);
    setLoading(true);
    try {
      let res;
      try {
        res = await api.instantLogin(targetUsername);
      } catch (instantErr) {
        // Fallback to standard login with test password test123 or demo123
        try {
          res = await api.login(targetUsername, 'test123');
        } catch (_) {
          res = await api.login(`${targetUsername}@spotpop.in`, 'test123');
        }
      }
      if (rememberMe) {
        localStorage.setItem('spotpop_token', res.token);
      } else {
        sessionStorage.setItem('spotpop_token', res.token);
      }
      onLoginSuccess(res.user, res.token, rememberMe);
    } catch (err: any) {
      setError(err.message || `Instant login for @${targetUsername} failed.`);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !username || !displayName || !password) {
      setError('Please fill in all required fields including password.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.register({
        email,
        username,
        displayName,
        password,
      });
      if (rememberMe) {
        localStorage.setItem('spotpop_token', res.token);
      } else {
        sessionStorage.setItem('spotpop_token', res.token);
      }
      onLoginSuccess(res.user, res.token, rememberMe);
    } catch (err: any) {
      setError(err.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!spotToDelete) return;
    setIsDeleting(true);
    try {
      if (onDeleteSpot) {
        await onDeleteSpot(spotToDelete);
      }
      setSpotToDelete(null);
    } catch (err: any) {
      setError(err.message || 'Failed to delete Pop.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Find user's owned spots
  const userSpots = currentUser
    ? allSpots.filter(s =>
      s.ownerId === currentUser.id ||
      currentUser.ownedSpotIds?.includes(s.id) ||
      s.creatorName.toLowerCase() === currentUser.displayName.toLowerCase() ||
      s.creatorName.toLowerCase() === currentUser.username.toLowerCase()
    )
    : [];

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-lg max-h-[92vh] flex flex-col bg-[#12141F] border border-white/15 rounded-3xl shadow-2xl overflow-hidden my-auto animate-fade-in">

        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between shrink-0 bg-black/40">
          <div className="flex items-center gap-2.5">
            <SpotPopLogo variant="icon" size={26} />
            <div>
              <h3 className="font-outfit font-bold text-base text-white leading-tight">
                {currentUser ? 'Your SpotPop Account' : 'Welcome to SpotPop'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {currentUser
                  ? 'Manage your personal spots and canvas profile'
                  : 'Join thousands of creators leaving their mark'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-full bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer text-base"
            title="Close (Esc)"
            aria-label="Close"
          >
            <AppIcon name="close" size="sm" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 no-scrollbar">
          {/* Guest Action Prompt Banner if directed from an action */}
          {!currentUser && noticeMessage && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#FF2E93]/20 to-purple-600/20 border border-[#FF2E93]/40 text-pink-100 text-xs flex items-center gap-3 shadow-lg">
              <AppIcon name="lock" size="md" className="text-pink-400 shrink-0" />
              <div className="font-medium leading-relaxed">{noticeMessage}</div>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-2 shadow-sm">
              <div className="flex items-center gap-2">
                <AppIcon name="alert" size="xs" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-rose-300 hover:text-white text-xs cursor-pointer"
                aria-label="Dismiss error"
              >
                <AppIcon name="close" size="xs" />
              </button>
            </div>
          )}

          {currentUser ? (
            // ================= LOGGED IN USER VIEW =================
            <div className="space-y-4">
              {/* Profile Card */}
              <div className="relative p-4 rounded-2xl bg-white/[0.04] border border-white/10 overflow-hidden shadow-lg backdrop-blur-sm">
                <div className="absolute -right-6 -top-6 w-28 h-28 bg-[#FF2E93]/10 rounded-full blur-2xl pointer-events-none" />

                <div className="flex items-start gap-3.5 relative z-10">
                  <div className="w-14 h-14 rounded-full p-[2px] bg-gradient-to-tr from-[#FF2E93] via-purple-500 to-cyan-400 shrink-0 shadow-md">
                    <div className="w-full h-full rounded-full bg-[#161826] overflow-hidden flex items-center justify-center text-xl font-black text-white">
                      {currentUser.avatarUrl ? (
                        <img src={currentUser.avatarUrl} alt={currentUser.displayName} className="w-full h-full object-cover" />
                      ) : (
                        currentUser.displayName.charAt(0).toUpperCase()
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-white text-base truncate font-outfit">
                          {currentUser.displayName}
                        </span>
                        {currentUser.role === 'admin' && (
                          <span className="px-2 py-0.5 rounded-md bg-yellow-400/20 text-yellow-300 border border-yellow-400/30 text-[10px] font-bold uppercase shrink-0">
                            Admin
                          </span>
                        )}
                      </div>

                      {onOpenCreatorProfile && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenCreatorProfile(currentUser.username);
                          }}
                          className="px-3 py-1 rounded-full bg-white/10 hover:bg-[#FF2E93]/20 hover:border-[#FF2E93]/40 border border-white/15 text-slate-200 hover:text-white text-xs font-semibold transition-all flex items-center gap-1 cursor-pointer shrink-0 active:scale-95 shadow-sm"
                        >
                          <span>View Profile</span>
                          <ArrowUpRight size={13} className="text-[#FF2E93]" />
                        </button>
                      )}
                    </div>

                    <div className="text-xs text-slate-400 truncate mt-0.5 font-medium">
                      @{currentUser.username} <span className="opacity-40">•</span> {currentUser.email}
                    </div>

                    <div className="text-[11px] text-slate-500 mt-1">
                      Member since {new Date(currentUser.createdAt).toLocaleDateString()}
                    </div>

                    {/* Social Counters */}
                    <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-white/10">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!currentUser?.username) return;
                          setNetworkModalType('followers');
                          setNetworkLoading(true);
                          try {
                            const net = await api.getUserNetwork(currentUser.username);
                            setNetworkUsers(net.followers);
                          } finally {
                            setNetworkLoading(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-pink-500/30 text-xs font-medium text-slate-300 hover:text-white transition-all cursor-pointer flex items-center gap-1.5 group"
                      >
                        <Users size={12} className="text-pink-400 group-hover:scale-110 transition-transform" />
                        <span><strong className="text-white font-bold">{networkCounts.followers}</strong> Followers</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          if (!currentUser?.username) return;
                          setNetworkModalType('following');
                          setNetworkLoading(true);
                          try {
                            const net = await api.getUserNetwork(currentUser.username);
                            setNetworkUsers(net.following);
                          } finally {
                            setNetworkLoading(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-purple-500/30 text-xs font-medium text-slate-300 hover:text-white transition-all cursor-pointer flex items-center gap-1.5 group"
                      >
                        <UserCheck size={12} className="text-purple-400 group-hover:scale-110 transition-transform" />
                        <span><strong className="text-white font-bold">{networkCounts.following}</strong> Following</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Private Account Setting Card */}
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-white/15 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-300 flex items-center justify-center shrink-0">
                    <Lock size={15} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <span>Private Account</span>
                      {isPrivateAccount && (
                        <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[9px] font-bold uppercase">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      When active, users must request to follow you. Only approved friends can unlock your pops.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleTogglePrivacy}
                  className={`w-11 h-6 rounded-full transition-all relative cursor-pointer shrink-0 border ${
                    isPrivateAccount
                      ? 'bg-gradient-to-r from-[#FF2E93] to-purple-600 border-pink-400/40 shadow-sm shadow-pink-500/30'
                      : 'bg-white/10 border-white/10 hover:bg-white/15'
                  }`}
                  role="switch"
                  aria-checked={isPrivateAccount}
                >
                  <span
                    className={`absolute top-1/2 -translate-y-1/2 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow-md transition-transform duration-200 ease-out ${
                      isPrivateAccount ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Quick Switch Test Account (Instant 1-Click Login for user1 .. user5) */}
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-pink-300 flex items-center gap-1.5 uppercase tracking-wider">
                    <Zap size={13} className="text-pink-400" />
                    <span>Switch Test Account</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 text-[10px] font-bold">
                    1-Click Instant
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {TEST_ACCOUNTS.map((tl) => {
                    const isCurrent = currentUser.username.toLowerCase() === tl.username;
                    return (
                      <button
                        key={tl.username}
                        type="button"
                        disabled={loading}
                        onClick={() => handleInstantLogin(tl.username)}
                        className={`p-2 rounded-xl border text-center transition-all cursor-pointer active:scale-95 flex flex-col items-center justify-center ${
                          isCurrent
                            ? 'bg-gradient-to-r from-[#FF2E93]/25 to-purple-600/25 border-pink-400/60 text-white ring-2 ring-pink-500/40 shadow-sm'
                            : 'bg-white/5 hover:bg-white/10 hover:border-white/20 border-white/10 text-slate-300 hover:text-white'
                        }`}
                        title={isCurrent ? `Currently signed in as @${tl.username}` : `Switch to @${tl.username}`}
                      >
                        <div className="text-base sm:text-lg">{tl.icon}</div>
                        <div className="text-[11px] font-bold truncate mt-0.5">{tl.username}</div>
                        <div className="text-[9px] text-slate-400 truncate">{tl.label}</div>
                        {isCurrent && (
                          <span className="mt-1 px-1.5 py-0.2 rounded-full bg-pink-500 text-white text-[8px] font-extrabold uppercase">
                            Active
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                    <span>Your Claimed Pops</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#FF2E93]/20 text-[#FF5EAA] text-[10px] font-bold">
                      {userSpots.length}
                    </span>
                  </h4>

                  {onStartCreate && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartCreate();
                      }}
                      className="px-2.5 py-1 rounded-xl bg-[#FF2E93]/15 hover:bg-[#FF2E93]/25 border border-[#FF2E93]/30 text-pink-300 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                    >
                      <Plus size={13} className="text-pink-400" />
                      <span>Create Another Pop</span>
                    </button>
                  )}
                </div>

                {userSpots.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-white/5 border border-white/5 text-center space-y-3">
                    <div className="w-10 h-10 rounded-2xl bg-white/5 mx-auto flex items-center justify-center text-pink-400">
                      <FileText size={20} />
                    </div>
                    <div className="text-xs text-slate-300 font-medium">
                      You haven&apos;t claimed a spot yet!
                    </div>
                    <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                      Place your permanent note, photo, drawing, or voice message on the world canvas.
                    </p>
                    {onStartCreate && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onStartCreate();
                        }}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF2E93] to-[#E6007A] text-white font-bold text-xs shadow-lg shadow-pink-500/20 active:scale-95 transition-all cursor-pointer"
                      >
                        Claim Your First Spot →
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1 no-scrollbar">
                    {userSpots.map((spot) => (
                      <div
                        key={spot.id}
                        className="p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/10 hover:border-white/15 transition-all flex items-center justify-between gap-3 group"
                      >
                        {/* Spot Info */}
                        <div
                          className="flex items-center gap-3 min-w-0 cursor-pointer flex-1"
                          onClick={() => {
                            onSelectSpot(spot);
                            onClose();
                          }}
                          title="Fly to this spot on canvas"
                        >
                          <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-white/15 shadow-sm bg-[#161826] flex items-center justify-center">
                            {spot.content?.imageUrl ? (
                              <img
                                src={spot.content.imageUrl}
                                alt=""
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                loading="lazy"
                              />
                            ) : spot.content?.audio ? (
                              <div className="w-full h-full flex items-center justify-center bg-purple-500/20 text-purple-300">
                                <Mic size={18} />
                              </div>
                            ) : (
                              <div
                                className="w-full h-full flex items-center justify-center"
                                style={{
                                  background: spot.background?.startsWith('#') ? spot.background : '#FEF08A',
                                }}
                              >
                                <FileText size={18} className="text-slate-800" />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-white text-xs truncate group-hover:text-[#FF5EAA] transition-colors">
                              {spot.content.headline || spot.creatorName}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                              <span className="font-semibold text-slate-300">
                                {spot.tier === 'big_pop' ? 'Big Pop' : 'Small Pop'}
                              </span>
                              <span className="opacity-40">•</span>
                              <span className="flex items-center gap-1">
                                <Eye size={11} className="text-slate-400" />
                                {(spot.viewsCount || 0).toLocaleString()}
                              </span>
                              {spot.content.audio && (
                                <>
                                  <span className="opacity-40">•</span>
                                  <span className="text-pink-300">Audio</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons: Fly, Edit, Delete */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          {/* Fly to spot */}
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSpot(spot);
                              onClose();
                            }}
                            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/15 text-slate-300 hover:text-white transition-all cursor-pointer border border-white/5 hover:border-white/15"
                            title="Fly to this spot on canvas"
                            aria-label="Fly to spot"
                          >
                            <Crosshair size={14} className="text-pink-400" />
                          </button>

                          {/* Edit spot */}
                          {onEditSpot && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onEditSpot(spot);
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#FF2E93]/15 to-purple-600/15 hover:from-[#FF2E93]/25 hover:to-purple-600/25 text-pink-200 border border-[#FF2E93]/30 text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-sm"
                              title="Edit headline, stickers, photo, background, and audio"
                              aria-label="Edit Pop"
                            >
                              <Pencil size={12} className="text-pink-400" />
                              <span className="hidden sm:inline">Edit</span>
                            </button>
                          )}

                          {/* Delete spot */}
                          {onDeleteSpot && (
                            <button
                              type="button"
                              onClick={() => setSpotToDelete(spot)}
                              className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 hover:text-rose-200 border border-rose-500/20 transition-all cursor-pointer flex items-center justify-center active:scale-95"
                              title="Delete Pop"
                              aria-label="Delete Pop"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Account Actions & Danger Zone */}
              <div className="pt-3 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Signed in as <strong className="text-white font-medium">@{currentUser.username}</strong></span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLogoutConfirm(true)}
                    className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/15 text-slate-300 hover:text-white border border-white/10 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <LogOut size={12} className="text-slate-400" />
                    <span>Sign Out</span>
                  </button>
                </div>

                {/* 1-Tap PWA Install Card */}
                <PWAInstallButton variant="card" />

                {/* Help & Support / Report Issue */}
                {onOpenHelpReport && (
                  <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-pink-500/30 transition-all flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-pink-500/10 border border-pink-500/20 text-pink-400 flex items-center justify-center shrink-0">
                        <HelpCircle size={15} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">Need Help or Found an Issue?</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          Send a message or bug report directly to the Admin
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenHelpReport();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 active:bg-pink-500/35 border border-pink-500/30 text-pink-300 hover:text-pink-100 text-xs font-semibold transition-all cursor-pointer shrink-0 shadow-sm"
                    >
                      Report Issue →
                    </button>
                  </div>
                )}

                <div className="p-3.5 rounded-2xl bg-gradient-to-r from-rose-950/25 to-red-950/15 border border-rose-500/20 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                      <AlertTriangle size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-rose-300">Danger Zone</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        Permanently delete account &amp; all owned canvas spots
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDeleteAccountConfirm(true)}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 active:bg-rose-500/35 border border-rose-500/30 text-rose-300 hover:text-rose-100 text-xs font-semibold transition-all cursor-pointer shrink-0 shadow-sm"
                  >
                    Delete Account
                  </button>
                </div>
              </div>
            </div>
          ) : (
            // ================= GUEST LOGIN / REGISTER VIEW =================
            <div className="space-y-4">
              {/* Tab Selector */}
              <div className="flex items-center gap-1.5 p-1 bg-white/5 rounded-2xl border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setError(null);
                  }}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${tab === 'login'
                    ? 'bg-gradient-to-r from-[#FF2E93] to-[#E6007A] text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                    }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('register');
                    setError(null);
                  }}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${tab === 'register'
                    ? 'bg-gradient-to-r from-[#FF2E93] to-[#E6007A] text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                    }`}
                >
                  Create Account
                </button>
              </div>

              {tab === 'login' ? (
                // SIGN IN FORM
                <form onSubmit={handleLogin} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Email or Username
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="e.g. vivek@spotpop.in or vivek"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white text-sm focus:border-[#FF2E93] focus:bg-white/10 focus:outline-hidden transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-300">
                        Password
                      </label>
                      <span className="text-[10px] text-slate-500">
                        (Demo accounts: demo123)
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-white/5 border border-white/15 text-white text-sm focus:border-[#FF2E93] focus:bg-white/10 focus:outline-hidden transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(p => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs cursor-pointer flex items-center justify-center"
                        title={showPassword ? 'Hide password' : 'Show password'}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        <AppIcon name={showPassword ? 'eye-off' : 'eye'} size="xs" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded-md accent-[#FF2E93] cursor-pointer"
                      />
                      <span className="text-xs text-slate-300 font-medium">Remember me</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#E6007A] text-white font-bold text-sm shadow-lg shadow-pink-500/25 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Signing In...</span>
                      </>
                    ) : (
                      <span>Sign In to SpotPop →</span>
                    )}
                  </button>

                  {/* 5 Instant Test User Logins (user1, user2, user3, user4, user5) */}
                  <div className="pt-3 border-t border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="text-[11px] font-bold text-pink-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Zap size={13} className="text-pink-400" />
                        <span>Instant Test Login (1-Click)</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 text-[10px] font-bold">
                        5 Test Users
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {TEST_ACCOUNTS.map((tl) => (
                        <button
                          key={tl.username}
                          type="button"
                          disabled={loading}
                          onClick={() => handleInstantLogin(tl.username)}
                          className="p-2 rounded-xl bg-white/[0.04] hover:bg-pink-500/15 border border-white/10 hover:border-pink-500/40 text-center transition-all cursor-pointer group active:scale-95 shadow-sm"
                          title={`Instant 1-Click Login as @${tl.username}`}
                        >
                          <div className="text-base sm:text-lg group-hover:scale-110 transition-transform">
                            {tl.icon}
                          </div>
                          <div className="text-[11px] font-bold text-white mt-1 group-hover:text-pink-300 truncate">
                            {tl.username}
                          </div>
                          <div className="text-[9px] text-slate-400 font-medium truncate">
                            {tl.label}
                          </div>
                        </button>
                      ))}
                    </div>

                    {/* Pre-existing Demo Accounts */}
                    <div className="pt-2 border-t border-white/5">
                      <div className="text-[10px] font-semibold text-slate-500 mb-1.5 uppercase tracking-wider text-center">
                        Or Demo Accounts
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => handleQuickDemoLogin('vivek@spotpop.in')}
                          className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-center transition-all cursor-pointer group"
                        >
                          <div className="text-xs font-bold text-white">⚡ Vivek</div>
                          <div className="text-[9px] text-slate-400">Creator</div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleQuickDemoLogin('admin@spotpop.in')}
                          className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-center transition-all cursor-pointer group"
                        >
                          <div className="text-xs font-bold text-white">👑 Admin</div>
                          <div className="text-[9px] text-slate-400">Moderator</div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleQuickDemoLogin('riya@spotpop.in')}
                          className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-center transition-all cursor-pointer group"
                        >
                          <div className="text-xs font-bold text-white">🌸 Riya</div>
                          <div className="text-[9px] text-slate-400">Artist</div>
                        </button>
                      </div>
                    </div>
                  </div>
                </form>
              ) : (
                // REGISTER FORM
                <form onSubmit={handleRegister} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Vivek Rathod"
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white text-sm focus:border-[#FF2E93] focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-300">
                        Username (Instagram Handle)
                      </label>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {username.length}/30
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">@</span>
                      <input
                        type="text"
                        value={username}
                        maxLength={30}
                        onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))}
                        placeholder="vivek"
                        required
                        className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white text-sm font-mono focus:border-[#FF2E93] focus:outline-hidden"
                      />
                    </div>
                    {/* Live Validation & Availability Status Badge */}
                    <div className="mt-1 text-[11px] min-h-[16px]">
                      {regUsernameCheck.checking ? (
                        <span className="text-slate-400 flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-full border border-slate-400 border-t-transparent animate-spin inline-block" />
                          <span>Checking availability...</span>
                        </span>
                      ) : regUsernameCheck.available === true ? (
                        <span className="text-emerald-400 font-medium flex items-center gap-1">
                          <AppIcon name="check" size="xs" />
                          <span>@{username} is available</span>
                        </span>
                      ) : regUsernameCheck.error ? (
                        <span className="text-rose-400 font-medium flex items-center gap-1">
                          <AppIcon name="close" size="xs" />
                          <span>{regUsernameCheck.error}</span>
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          3-30 letters, numbers, periods, and underscores.
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. vivek@gmail.com"
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white text-sm focus:border-[#FF2E93] focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Choose a password"
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-white/5 border border-white/15 text-white text-sm focus:border-[#FF2E93] focus:outline-hidden"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(p => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs cursor-pointer flex items-center justify-center"
                        title={showPassword ? 'Hide password' : 'Show password'}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        <AppIcon name={showPassword ? 'eye-off' : 'eye'} size="xs" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Confirm Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-type your password"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white text-sm focus:border-[#FF2E93] focus:outline-hidden"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#E6007A] text-white font-bold text-sm shadow-lg shadow-pink-500/25 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
                  >
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Creating Account...</span>
                      </>
                    ) : (
                      <span>Create Account & Join SpotPop →</span>
                    )}
                  </button>
                </form>
              )}

              {/* 1-Tap PWA Install Card for Guests */}
              <PWAInstallButton variant="card" className="mt-4" />
            </div>
          )}

          {/* Mobile-accessible Legal, Help & Transparency Links */}
          {(onOpenPolicy || onOpenHelpReport) && (
            <div className="pt-3 mt-3 border-t border-white/10 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] text-slate-400">
              {onOpenPolicy && (
                <>
                  <button type="button" onClick={() => { onClose(); onOpenPolicy('terms'); }} className="hover:text-white transition-colors cursor-pointer py-1">Terms</button>
                  <span>·</span>
                  <button type="button" onClick={() => { onClose(); onOpenPolicy('privacy'); }} className="hover:text-white transition-colors cursor-pointer py-1">Privacy</button>
                  <span>·</span>
                  <button type="button" onClick={() => { onClose(); onOpenPolicy('refund'); }} className="hover:text-white transition-colors cursor-pointer py-1">Refunds</button>
                  <span>·</span>
                  <button type="button" onClick={() => { onClose(); onOpenPolicy('content'); }} className="hover:text-white transition-colors cursor-pointer py-1">Content Policy</button>
                </>
              )}
              {onOpenHelpReport && !currentUser && (
                <>
                  <span>·</span>
                  <button type="button" onClick={() => { onClose(); onOpenHelpReport(); }} className="text-pink-400 hover:text-pink-300 font-semibold transition-colors cursor-pointer py-1">Help &amp; Report</button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Delete Spot Confirmation Modal */}
      <ConfirmModal
        isOpen={!!spotToDelete}
        title="Delete This Pop?"
        message={spotToDelete ? `Are you sure you want to permanently delete "${spotToDelete.content.headline || spotToDelete.creatorName}"? This will permanently remove the Pop and free up its space on the canvas.` : ''}
        confirmText="Yes, Delete Pop"
        cancelText="Cancel"
        danger={true}
        warningBadge="Permanent action. The spot and all its content will be removed."
        icon="🗑️"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setSpotToDelete(null)}
      />

      {/* Logout Confirmation Modal */}
      <ConfirmModal
        isOpen={showLogoutConfirm}
        title="Log Out of SpotPop?"
        message={`Are you sure you want to log out from @${currentUser?.username}? You can log back in anytime.`}
        confirmText="Log Out"
        cancelText="Cancel"
        danger={false}
        icon={<AppIcon name="log-out" size="md" className="text-white" />}
        onConfirm={() => {
          setShowLogoutConfirm(false);
          onLogout();
          onClose();
        }}
        onCancel={() => setShowLogoutConfirm(false)}
      />

      {/* Delete Account Confirmation Modal */}
      <ConfirmModal
        isOpen={showDeleteAccountConfirm}
        title="Delete Your Account Permanently?"
        message={`Are you sure you want to permanently delete your account (@${currentUser?.username})?`}
        confirmText="Yes, Delete Everything"
        cancelText="Cancel"
        danger={true}
        warningBadge="⚠️ PERMANENT DANGER: All your published Spots on the canvas, likes, comments, and profile data will be permanently wiped immediately. This cannot be undone."
        icon={<AppIcon name="trash" size="md" className="text-rose-400" />}
        isLoading={isDeletingAccount}
        onConfirm={handleDeleteAccount}
        onCancel={() => setShowDeleteAccountConfirm(false)}
      />
      {/* Network Modal Sheet (Followers / Following) */}
      {networkModalType && (
        <div
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setNetworkModalType(null)}
        >
          <div
            className="bg-[#1A1D2D] border border-white/15 rounded-3xl p-5 w-full max-w-sm shadow-2xl flex flex-col max-h-[70vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h4 className="text-sm font-bold text-white capitalize font-outfit flex items-center gap-2">
                <AppIcon name={networkModalType === 'followers' ? 'users' : 'sparkles'} size="sm" className="text-pink-400" />
                <span>{networkModalType === 'followers' ? 'Followers' : 'Following'}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-slate-300">
                  {networkUsers.length}
                </span>
              </h4>
              <button
                onClick={() => setNetworkModalType(null)}
                className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center text-xs cursor-pointer"
                aria-label="Close"
              >
                <AppIcon name="close" size="xs" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-2 no-scrollbar">
              {networkLoading ? (
                <div className="py-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                  <span className="w-4 h-4 rounded-full border-2 border-[#FF2E93] border-t-transparent animate-spin" />
                  <span>Loading network...</span>
                </div>
              ) : networkUsers.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No {networkModalType} yet.
                </div>
              ) : (
                networkUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#FF2E93] to-purple-600 flex items-center justify-center text-white font-bold text-xs shrink-0 overflow-hidden">
                        {u.avatarUrl ? (
                          <img src={u.avatarUrl} alt={u.displayName} className="w-full h-full object-cover" />
                        ) : (
                          u.displayName?.charAt(0).toUpperCase() || 'U'
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">{u.displayName}</div>
                        <div className="text-[10px] text-slate-400 truncate font-mono">@{u.username}</div>
                      </div>
                    </div>

                    {networkModalType === 'followers' && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!currentUser?.username) return;
                          try {
                            await api.removeFollower(currentUser.username, u.id);
                            setNetworkUsers(prev => prev.filter(x => x.id !== u.id));
                            setNetworkCounts(prev => ({ ...prev, followers: Math.max(0, prev.followers - 1) }));
                          } catch (e: any) {
                            setError(e.message || 'Failed to remove follower');
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-white/10 text-[10px] font-semibold transition-all cursor-pointer"
                      >
                        Remove
                      </button>
                    )}

                    {networkModalType === 'following' && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const target = u.username || u.id;
                            await api.unfollowUser(target);
                            setNetworkUsers(prev => prev.filter(x => x.id !== u.id && x.username !== u.username));
                            setNetworkCounts(prev => ({ ...prev, following: Math.max(0, prev.following - 1) }));
                            try {
                              const saved = localStorage.getItem('spotpop_followed_creators');
                              const set = saved ? new Set(JSON.parse(saved)) : new Set();
                              set.delete(target);
                              if (u.username) set.delete(u.username);
                              if (u.id) set.delete(u.id);
                              localStorage.setItem('spotpop_followed_creators', JSON.stringify(Array.from(set)));
                            } catch { }
                          } catch (e: any) {
                            setError(e.message || 'Failed to unfollow user');
                          }
                        }}
                        className="px-3 py-1 rounded-lg bg-white/10 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 border border-white/15 hover:border-rose-500/40 text-[10px] font-semibold transition-all cursor-pointer group flex items-center gap-1"
                        title="Click to unfollow this creator"
                      >
                        <span className="group-hover:hidden">Following ⌵</span>
                        <span className="hidden group-hover:inline text-rose-400">Unfollow</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
