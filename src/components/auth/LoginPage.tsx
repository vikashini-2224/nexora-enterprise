import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import LoginIllustration from './LoginIllustration';

interface LoginPageProps {
  onDemoLogin: (name: string, role: 'Manager' | 'Employee') => void;
}

const DEMO_ACCOUNTS: { name: string; role: 'Manager' | 'Employee'; email: string }[] = [
  { name: 'Vikashini', role: 'Manager', email: 'aarav.mehta@nexora.test' },
  { name: 'Priya Srinivasan', role: 'Employee', email: 'sarah.lin@nexora.test' },
  { name: 'Arun Kumar', role: 'Employee', email: 'rohan.kapoor@nexora.test' },
  { name: 'Divya Nair', role: 'Employee', email: 'emily.chen@nexora.test' },
  { name: 'Naveen Reddy', role: 'Employee', email: 'daniel.osei@nexora.test' },
];

export function LoginPage({ onDemoLogin }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showDemoList, setShowDemoList] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (!emailOk) {
      setError('Please enter a valid work email.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      const matched = DEMO_ACCOUNTS.find(
        (a) => a.email.toLowerCase() === email.trim().toLowerCase()
      );
      onDemoLogin(matched ? matched.name : 'Vikashini', matched ? matched.role : 'Manager');
      return;
    }
    setLoading(true);
    const { data, error: authErr } = await supabase.auth.signInWithPassword({ email, password });
    if (authErr) {
      setLoading(false);
      setError(authErr.message);
      return;
    }
    const { data: emp } = await supabase
      .from('employees')
      .select('full_name, role')
      .eq('auth_user_id', data.user.id)
      .maybeSingle();
    setLoading(false);
    onDemoLogin(
      emp?.full_name ?? email.split('@')[0],
      (emp?.role as 'Manager' | 'Employee') ?? 'Manager'
    );
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-white">
      {/* Left: Form */}
      <div className="flex flex-col justify-center px-8 sm:px-16 lg:px-20 py-12">
        <div className="w-full max-w-sm mx-auto space-y-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-lg">
              N
            </div>
            <div>
              <div className="font-bold text-slate-900 leading-none">Nexora</div>
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 mt-0.5">
                ENTERPRISE
              </div>
            </div>
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-900">Welcome to Nexora</h1>
            <p className="text-sm text-slate-500 mt-1">
              Sign in to manage client emails, tasks, and accounting workflows.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Work email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
            >
              {loading ? 'Signing in...' : 'Continue'}
            </button>
          </form>

          <div className="relative flex items-center justify-center">
            <div className="border-t border-slate-200 w-full" />
            <span className="bg-white px-3 text-xs text-slate-400">or</span>
            <div className="border-t border-slate-200 w-full" />
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowDemoList((s) => !s)}
              className="w-full py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-800"
            >
              Explore Demo
            </button>

            {showDemoList && (
              <div className="p-2 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Demo Mode — Select Employee
                </div>
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.name}
                    onClick={() => onDemoLogin(acc.name, acc.role)}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-white text-xs flex items-center justify-between"
                  >
                    <span className="font-semibold text-slate-900">{acc.name}</span>
                    <span className="text-slate-500">{acc.role}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Animated Workflow Illustration */}
      <div className="hidden lg:block">
        <LoginIllustration />
      </div>
    </div>
  );
}
