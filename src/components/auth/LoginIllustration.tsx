import type { CSSProperties } from 'react';
import { Mail, Sparkles, UserCheck, FileText, Send } from 'lucide-react';

const steps = [
  [Mail, 'Email received', 'Please do my 2026 tax return'],
  [Sparkles, 'AI sorted it', 'Tax Return, 96% confidence'],
  [UserCheck, 'Owner assigned', 'Priya Srinivasan, NEX-1043'],
  [FileText, 'Document linked', 'Trial Balance PDF'],
  [Send, 'Waiting for approval', 'A person reviews before sending'],
] as const;

const colors = ['#3b82f6', '#6366f1', '#8b5cf6', '#0891b2', '#059669'];

const css = `
.nx-wrap{min-height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:40px 24px;background:radial-gradient(circle at 12% 10%,rgba(59,130,246,.45),transparent 45%),radial-gradient(circle at 90% 25%,rgba(139,92,246,.42),transparent 45%),radial-gradient(circle at 55% 100%,rgba(6,182,212,.3),transparent 50%),#0a0f24;color:#fff;font-family:Inter,system-ui,sans-serif}
.nx-wrap *{box-sizing:border-box;margin:0;padding:0}
.nx-in{width:100%;max-width:380px}
.nx-in h2{font-size:30px;line-height:1.2;font-weight:800}
.nx-sub{margin-top:8px!important;font-size:14px;line-height:1.5;color:#c3cbe6}
.nx-list{list-style:none;margin-top:32px!important}
.nx-step{position:relative;display:flex;gap:16px;align-items:center;height:76px}
.nx-step:not(:last-child)::before,.nx-step:not(:last-child)::after{content:"";position:absolute;left:21px;top:60px;width:2px;height:32px;background:rgba(255,255,255,.16)}
.nx-step:not(:last-child)::after{background:var(--c);transform-origin:top;animation:nx-line 10s linear infinite both;animation-delay:var(--d)}
.nx-dot{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;border:2px solid rgba(255,255,255,.16);animation:nx-dot 10s ease-out infinite both;animation-delay:var(--d)}
.nx-label{animation:nx-label 10s ease-out infinite both;animation-delay:var(--d)}
.nx-label b{display:block;font-size:15px}
.nx-label span{font-size:12.5px;color:#c3cbe6}
@keyframes nx-dot{0%{background:transparent;transform:scale(1)}5%{background:var(--c);border-color:var(--c);box-shadow:0 0 28px var(--c);transform:scale(1.15)}9%,70%{background:var(--c);border-color:var(--c);box-shadow:0 0 16px var(--c);transform:scale(1)}78%,100%{background:transparent;border-color:rgba(255,255,255,.16);box-shadow:none}}
@keyframes nx-label{0%{opacity:.3;transform:none}6%,70%{opacity:1;transform:translateX(4px)}78%,100%{opacity:.3;transform:none}}
@keyframes nx-line{0%,6%{transform:scaleY(0);opacity:1}14%,70%{transform:scaleY(1);opacity:1}78%,100%{transform:scaleY(1);opacity:0}}
@media (prefers-reduced-motion:reduce){.nx-wrap *,.nx-wrap *::after{animation:none!important}}
`;

export default function LoginIllustration() {
  return (
    <div className="nx-wrap">
      <style>{css}</style>
      <div className="nx-in">
        <h2>From email to action.</h2>
        <p className="nx-sub">One workspace for your entire accounting workflow.</p>
        <ol className="nx-list">
          {steps.map(([Icon, title, detail], i) => (
            <li
              className="nx-step"
              key={title}
              style={{ '--d': `${i * 1.4}s`, '--c': colors[i] } as CSSProperties}
            >
              <div className="nx-dot">
                <Icon size={18} />
              </div>
              <div className="nx-label">
                <b>{title}</b>
                <span>{detail}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
