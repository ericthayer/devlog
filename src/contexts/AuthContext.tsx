import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../utils/supabase';
import { getStudioUrl } from '../utils/siteUrl';
import { User, UserRole } from '../types';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, role: UserRole, requestPublisher?: boolean) => Promise<void>;
  signInWithProvider: (provider: 'google' | 'github') => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

const getUserRole = async (userId: string): Promise<UserRole> => {
  const { data, error } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .single();
  
  if (error || !data) {
    // If no role exists (OAuth first-time login), create reader role
    await supabase.from('user_roles').insert({
      user_id: userId,
      role: 'reader',
      publisher_requested: false
    });
    return 'reader';
  }
  
  return data.role as UserRole;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const resolveUser = async (session: Session | null): Promise<void> => {
      try {
        if (!session?.user) {
          if (active) setUser(null);
          return;
        }
        let role: UserRole = 'reader';
        try {
          role = await getUserRole(session.user.id);
        } catch (err) {
          // Least-privilege fallback: never block the app on a role lookup failure.
          console.error('Failed to resolve user role', err);
        }
        if (active) {
          setUser({ id: session.user.id, email: session.user.email ?? '', role });
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    // onAuthStateChange fires INITIAL_SESSION on subscribe, so a separate
    // getSession() call is unnecessary. The callback runs while supabase-js
    // holds its auth lock; awaiting another Supabase call inside it (the
    // user_roles query) deadlocks session restore on reload. Defer the work
    // out of the callback so the lock is released first.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => {
        void resolveUser(session);
      }, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    if (data.user) {
      const role = await getUserRole(data.user.id);
      setUser({
        id: data.user.id,
        email: data.user.email!,
        role
      });
    }
  };

  const signUp = async (email: string, password: string, role: UserRole, requestPublisher: boolean = false) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Without this, Supabase uses the project Site URL (currently localhost).
        emailRedirectTo: getStudioUrl()
      }
    });

    if (error) throw error;

    // Create role record
    if (data.user) {
      await supabase.from('user_roles').insert({
        user_id: data.user.id,
        role,
        publisher_requested: requestPublisher
      });

      // With email confirmation on, signUp returns no session until the link is
      // clicked. Only treat the user as signed in once a session exists.
      if (data.session) {
        setUser({
          id: data.user.id,
          email: data.user.email!,
          role
        });
      }
    }
  };

  const signInWithProvider = async (provider: 'google' | 'github') => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: getStudioUrl()
      }
    });

    if (error) throw error;

    // Note: User data will be set via onAuthStateChange after redirect
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signInWithProvider, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};
