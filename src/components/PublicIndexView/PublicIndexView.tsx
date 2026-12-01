import React, { useEffect, useState } from 'react';
import { TimelineView } from '../TimelineView';
import { CaseStudy } from '../../types';
import { listPublishedPosts } from '../../services/publicPostService';
import { navigate } from '../../router/useRoute';
import { postPath } from '../../router/routes';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; posts: CaseStudy[] };

const hrefFor = (study: CaseStudy): string => postPath(study.slug ?? '');

/** Public list of published posts at `/`. */
export const PublicIndexView: React.FC = () => {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  useEffect(() => {
    document.title = 'DEVSIGNER LOG';
    let active = true;
    listPublishedPosts()
      .then(posts => { if (active) setState({ kind: 'ready', posts }); })
      .catch(err => {
        console.error('Failed to load published posts', err);
        if (active) setState({ kind: 'error' });
      });
    return () => { active = false; };
  }, []);

  if (state.kind !== 'ready') {
    return (
      <p role="status" aria-live="polite" className="p-4 md:p-12 mono text-sm font-black uppercase">
        {state.kind === 'loading' ? 'LOADING...' : 'Posts could not be loaded. Try again in a moment.'}
      </p>
    );
  }

  return (
    <>
      <h1 className="sr-only">DEVSIGNER LOG</h1>
      <h2 className="sr-only">Published posts</h2>
      <TimelineView
        caseStudies={state.posts}
        assetsCount={state.posts.reduce((acc, s) => acc + s.artifacts.length, 0)}
        onSelectStudy={study => navigate(hrefFor(study))}
        getStudyHref={hrefFor}
        showStatusFilter={false}
      />
    </>
  );
};
