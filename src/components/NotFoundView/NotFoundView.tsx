import React, { useEffect } from 'react';
import { Icon } from '../Icon';
import { Link } from '../../router/Link';

/** Shown for unknown paths and for slugs with no published post (drafts included). */
export const NotFoundView: React.FC = () => {
  useEffect(() => {
    document.title = 'Not found · DEVSIGNER LOG';
  }, []);

  return (
    <section className="p-4 md:p-12" aria-labelledby="not-found-heading">
      <div className="border-4 border-dashed border-zinc-300 p-16 md:p-32 flex flex-col items-center justify-center text-center bg-white">
        <Icon name="MonitorX" size={100} className="text-zinc-200 mb-8" />
        <h1 id="not-found-heading" className="mono font-black text-3xl text-zinc-500 uppercase italic">
          Record_Not_Found
        </h1>
        <p className="mono text-xs text-zinc-500 mt-4 uppercase">This page does not exist or is not published.</p>
        <Link to="/" className="mt-8 mono text-xs font-black uppercase underline underline-offset-4">
          Back to all posts
        </Link>
      </div>
    </section>
  );
};
