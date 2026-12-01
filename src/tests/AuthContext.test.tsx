import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../contexts/AuthContext';

type AuthCallback = (event: string, session: unknown) => void;

const mocks = vi.hoisted(() => ({
  callback: null as AuthCallback | null,
  lockHeld: false,
  signUp: vi.fn(),
  roleQuery: vi.fn(),
}));

vi.mock('../utils/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: AuthCallback) => {
        mocks.callback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      signUp: mocks.signUp,
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          // Mirrors supabase-js: a query issued while the auth lock is held never resolves.
          single: () => (mocks.lockHeld ? new Promise(() => {}) : mocks.roleQuery()),
        }),
      }),
      insert: vi.fn().mockResolvedValue({ error: null }),
    }),
  },
}));

const Probe = () => {
  const { user, loading } = useAuth();
  return <div>{loading ? 'LOADING' : user ? `USER:${user.email}:${user.role}` : 'ANON'}</div>;
};

const fireAuthEvent = (event: string, session: unknown): void => {
  // Simulate supabase-js holding its auth lock for the synchronous part of the callback.
  mocks.lockHeld = true;
  mocks.callback?.(event, session);
  mocks.lockHeld = false;
};

describe('AuthProvider session restore', () => {
  beforeEach(() => {
    mocks.callback = null;
    mocks.roleQuery.mockReset();
    mocks.signUp.mockReset();
  });

  it('resolves loading after a restored session on reload', async () => {
    mocks.roleQuery.mockResolvedValue({ data: { role: 'publisher' }, error: null });
    render(<AuthProvider><Probe /></AuthProvider>);
    expect(screen.getByText('LOADING')).toBeInTheDocument();

    fireAuthEvent('INITIAL_SESSION', { user: { id: 'u1', email: 'a@b.co' } });

    await waitFor(() => expect(screen.getByText('USER:a@b.co:publisher')).toBeInTheDocument());
  });

  it('resolves loading with no session', async () => {
    render(<AuthProvider><Probe /></AuthProvider>);
    fireAuthEvent('INITIAL_SESSION', null);
    await waitFor(() => expect(screen.getByText('ANON')).toBeInTheDocument());
  });

  it('falls back to reader when the role lookup throws', async () => {
    mocks.roleQuery.mockRejectedValue(new Error('network'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<AuthProvider><Probe /></AuthProvider>);
    fireAuthEvent('INITIAL_SESSION', { user: { id: 'u1', email: 'a@b.co' } });
    await waitFor(() => expect(screen.getByText('USER:a@b.co:reader')).toBeInTheDocument());
  });
});

describe('AuthProvider signUp', () => {
  it('sends the site URL as the email confirmation redirect', async () => {
    mocks.signUp.mockResolvedValue({ data: { user: null, session: null }, error: null });
    let signUp: ReturnType<typeof useAuth>['signUp'] | null = null;
    const Grab = () => {
      signUp = useAuth().signUp;
      return null;
    };
    render(<AuthProvider><Grab /></AuthProvider>);
    await signUp!('a@b.co', 'pw', 'reader');
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: 'a@b.co',
      password: 'pw',
      options: { emailRedirectTo: `${window.location.origin}/studio` },
    });
  });
});
