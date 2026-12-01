import React, { useEffect, useState } from 'react';
import { ArticleView } from '../ArticleView';
import { NotFoundView } from '../NotFoundView/NotFoundView';
import { CaseStudy } from '../../types';
import { getPublishedPost } from '../../services/publicPostService';
import { navigate } from '../../router/useRoute';

interface PublicPostViewProps {
  slug: string;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'notFound' }
  | { kind: 'ready'; post: CaseStudy };

/** Public, read-only post page at `/posts/:slug`. */
export const PublicPostView: React.FC<PublicPostViewProps> = ({ slug }) => {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    setState({ kind: 'loading' });
    getPublishedPost(slug)
      .then(post => {
        if (!active) return;
        setState(post ? { kind: 'ready', post } : { kind: 'notFound' });
      })
      .catch(err => {
        console.error('Failed to load post', err);
        if (active) setState({ kind: 'error' });
      });
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (state.kind === 'ready') {
      document.title = `${state.post.seoMetadata?.title || state.post.title} · DEVSIGNER LOG`;
    }
  }, [state]);

  if (state.kind === 'notFound') return <NotFoundView />;

  if (state.kind !== 'ready') {
    return (
      <p role="status" aria-live="polite" className="p-4 md:p-12 mono text-sm font-black uppercase">
        {state.kind === 'loading' ? 'LOADING...' : 'This post could not be loaded. Try again in a moment.'}
      </p>
    );
  }

  return <ArticleView study={state.post} onBack={() => navigate('/')} />;
};
