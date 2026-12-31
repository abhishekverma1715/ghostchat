import { ArrowRight, Download, KeyRound, Link2, Lock, MessageSquare, ShieldCheck, Trash2 } from 'lucide-react';
import type { ThemeMode } from '../../types/chat';
import { BrandLogo } from '../ui/BrandLogo';
import { Button } from '../ui/Button';
import { ThemeToggle } from '../ui/ThemeToggle';
import { ChatPreview } from './ChatPreview';

interface LandingPageProps {
  theme: ThemeMode;
  showInstallButton: boolean;
  onToggleTheme: () => void;
  onInstallApp: () => void;
  onCreateRoom: () => void;
  onOpenJoin: () => void;
}

const STEPS = [
  {
    number: '01',
    icon: MessageSquare,
    title: 'Create a private room',
    description:
      'Generate an isolated session and a 256-bit encryption key locally inside your browser. No sign-up required.',
  },
  {
    number: '02',
    icon: Link2,
    title: 'Share the one-time link',
    description:
      'Send the invitation URL to the other person. The decryption key stays inside the URL fragment after the # symbol.',
  },
  {
    number: '03',
    icon: Trash2,
    title: 'Chat and leave no trace',
    description:
      'Messages live only in memory during the conversation. Ending the session wipes keys and history immediately.',
  },
];

const SECURITY_POINTS = [
  {
    icon: Lock,
    title: 'AES-256-GCM Encryption',
    description:
      'Every message, reply, typing state, and reaction is encrypted via the browser Web Crypto API before leaving your session.',
  },
  {
    icon: KeyRound,
    title: 'Fragment-Only Key Exchange',
    description:
      'Room keys are stored only in the URL hash fragment, keeping them out of HTTP requests, cookies, and analytics.',
  },
  {
    icon: ShieldCheck,
    title: 'Private Encrypted Calling',
    description:
      'Every audio and video call derives its own isolated room and secret via HKDF-SHA256 with WebRTC DTLS-SRTP media encryption.',
  },
];

export function LandingPage({
  theme,
  showInstallButton,
  onToggleTheme,
  onInstallApp,
  onCreateRoom,
  onOpenJoin,
}: LandingPageProps) {
  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-surface)] text-[var(--text-primary)]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-6xl h-14 px-4 sm:px-6 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="inline-flex items-center focus-visible:outline-none rounded-md"
            aria-label="GhostChat home"
          >
            <BrandLogo size="sm" />
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-[13.5px] font-medium text-[var(--text-secondary)]"
          >
            <a
              href="#how-it-works"
              className="hover:text-[var(--text-primary)] transition-colors"
            >
              How it works
            </a>
            <a
              href="#security"
              className="hover:text-[var(--text-primary)] transition-colors"
            >
              Security
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {showInstallButton && (
              <button
                type="button"
                onClick={onInstallApp}
                aria-label="Install GhostChat mobile app"
                title="Install App"
                className="h-9 px-2.5 sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
              >
                <Download className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <Button size="sm" onClick={onCreateRoom}>
              <span className="hidden sm:inline">Create Private Chat</span>
              <span className="sm:hidden">New Chat</span>
            </Button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 max-w-xl">
              <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)] mb-4">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>End-to-end encrypted · Disposable sessions</span>
              </div>

              <h1 className="text-[30px] sm:text-[38px] lg:text-[42px] font-semibold tracking-[-0.025em] leading-[1.12] text-[var(--text-primary)]">
                Private messaging that vanishes when you leave.
              </h1>

              <p className="mt-4 text-[15.5px] leading-[1.6] text-[var(--text-secondary)]">
                GhostChat is a calm, familiar one-on-one chat built for confidential
                conversations. No accounts, no phone numbers, and no stored message
                history.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button onClick={onCreateRoom} className="h-11 px-5 text-[14.5px]">
                  <span>Create Private Chat</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="secondary"
                  onClick={onOpenJoin}
                  className="h-11 px-4 text-[14.5px]"
                >
                  Join with Invite Link
                </Button>
              </div>

              <p className="mt-5 text-[12.5px] text-[var(--text-muted)]">
                Works across browser tabs and devices with zero registration.
              </p>
            </div>

            <div className="lg:col-span-6 lg:pl-4">
              <ChatPreview />
            </div>
          </div>
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          className="border-t border-[var(--border)] bg-[var(--bg-surface-subtle)]"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 sm:py-16">
            <div className="max-w-lg mb-8">
              <h2 className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                How it works
              </h2>
              <p className="mt-1.5 text-[14.5px] text-[var(--text-secondary)]">
                Start an encrypted conversation in three straightforward steps.
              </p>
            </div>

            <ol className="grid grid-cols-1 md:grid-cols-3 border-t border-[var(--border)]">
              {STEPS.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li
                    key={step.number}
                    className={`py-6 md:px-6 first:md:pl-0 last:md:pr-0 border-b md:border-b-0 border-[var(--border)] ${
                      index < STEPS.length - 1 ? 'md:border-r md:border-[var(--border)]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <Icon
                        className="h-[18px] w-[18px] text-[var(--accent)]"
                        aria-hidden="true"
                      />
                      <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                        {step.number}
                      </span>
                    </div>
                    <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                      {step.description}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Privacy & Encryption */}
        <section id="security" className="border-t border-[var(--border)] bg-[var(--bg-surface)]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 sm:py-16">
            <div className="max-w-lg mb-8">
              <h2 className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                Built around verifiable privacy
              </h2>
              <p className="mt-1.5 text-[14.5px] text-[var(--text-secondary)]">
                Practical cryptography using standard browser APIs — no black boxes.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {SECURITY_POINTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title}>
                    <div className="flex items-center gap-2 mb-2">
                      <Icon
                        className="h-4 w-4 text-[var(--accent)] shrink-0"
                        aria-hidden="true"
                      />
                      <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </h3>
                    </div>
                    <p className="text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Simple Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-[13px] text-[var(--text-muted)]">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" />
            <span>·</span>
            <span>Ephemeral encrypted messaging</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#how-it-works" className="hover:text-[var(--text-primary)]">
              How it works
            </a>
            <a href="#security" className="hover:text-[var(--text-primary)]">
              Security
            </a>
            <button
              type="button"
              onClick={onCreateRoom}
              className="hover:text-[var(--text-primary)]"
            >
              Start chat
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
