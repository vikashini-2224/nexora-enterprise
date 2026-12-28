interface SignedOutPageProps {
  lastUser: { name: string; role: 'Manager' | 'Employee'; email: string };
  onContinueAs: () => void;
  onUseAnother: () => void;
}

export function SignedOutPage({
  lastUser,
  onContinueAs,
  onUseAnother,
}: SignedOutPageProps) {
  const initials = lastUser.name
    .split(' ')
    .map((n) => n[0])
    .join('');

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-6">
      <div className="w-full max-w-sm text-center space-y-5">
        <div className="w-14 h-14 rounded-full bg-blue-100 text-blue-700 font-bold text-lg flex items-center justify-center mx-auto">
          {initials}
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">You&apos;re signed out.</h1>
          <p className="text-sm text-slate-500 mt-1">
            Sign back in to pick up where you left off.
          </p>
        </div>

        <button
          onClick={onContinueAs}
          className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
        >
          Continue as {lastUser.name}
        </button>

        <div className="text-xs text-slate-500">{lastUser.email}</div>

        <button
          onClick={onUseAnother}
          className="text-xs font-semibold text-blue-600 hover:underline"
        >
          Use another account
        </button>
      </div>
    </div>
  );
}
