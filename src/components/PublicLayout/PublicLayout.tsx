import React from 'react';
import { Link } from '../../router/Link';
import { STUDIO_PATH } from '../../router/routes';

interface PublicLayoutProps {
  children: React.ReactNode;
}

/** Shell for signed-out pages: brand link home, content, and a quiet studio link. */
export const PublicLayout: React.FC<PublicLayoutProps> = ({ children }) => (
  <div className="min-h-dvh flex flex-col bg-[#F9F9F9] selection:bg-amber-300 selection:text-black">
    <header className="bg-white border-b-4 border-black p-4 md:p-6 z-40 flex justify-between items-center gap-3">
      <Link to="/" className="min-w-0 focus-visible:outline focus-visible:outline-4 focus-visible:outline-amber-300">
        <span className="block text-[clamp(1.125rem,0.5rem+3vw,1.5rem)] md:text-4xl font-black uppercase italic tracking-tighter leading-none">
          Devsigner_<wbr />Log
        </span>
        <span className="inline-block mt-1 mono text-[8px] font-bold bg-black text-amber-300 px-1.5 py-0.5 uppercase tracking-widest">
          PUBLIC_FEED
        </span>
      </Link>
    </header>

    <main id="main" className="flex-1">
      {children}
    </main>

    <footer className="p-4 md:p-12 flex justify-end">
      <Link
        to={STUDIO_PATH}
        className="mono text-[10px] font-black uppercase opacity-40 hover:opacity-100 focus-visible:opacity-100 underline underline-offset-4"
      >
        Studio_Sign_In
      </Link>
    </footer>
  </div>
);
