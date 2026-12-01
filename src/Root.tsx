import React, { Suspense, lazy } from 'react';
import { AuthProvider } from './contexts/AuthContext';
import { useRoute } from './router/useRoute';
import { PublicLayout } from './components/PublicLayout/PublicLayout';
import { PublicIndexView } from './components/PublicIndexView/PublicIndexView';
import { PublicPostView } from './components/PublicPostView/PublicPostView';
import { NotFoundView } from './components/NotFoundView/NotFoundView';

// The studio (editor, upload, Gemini) is split out so public visitors don't download it.
const App = lazy(() => import('./App'));

/** Top-level route switch: public pages need no auth; `/studio` is the existing app. */
export const Root: React.FC = () => {
  const route = useRoute();

  switch (route.name) {
    case 'studio':
      return (
        <AuthProvider>
          <Suspense fallback={<p role="status" className="h-screen flex items-center justify-center text-2xl font-black mono">LOADING...</p>}>
            <App />
          </Suspense>
        </AuthProvider>
      );
    case 'publicIndex':
      return <PublicLayout><PublicIndexView /></PublicLayout>;
    case 'post':
      return <PublicLayout><PublicPostView key={route.slug} slug={route.slug} /></PublicLayout>;
    case 'notFound':
      return <PublicLayout><NotFoundView /></PublicLayout>;
  }
};
