import React from 'react';

/**
 * Numbered section heading for the article page ("01/ THE_CHALLENGE").
 *
 * Keeps the brutalist look (black weight, uppercase, italic, amber rule)
 * but sizes the label fluidly so underscore-joined labels fit a 390px
 * phone, and lets the label shrink and wrap inside the flex row instead
 * of pushing past the screen edge. Desktop size is unchanged (text-4xl).
 */
export interface SectionHeadingProps extends React.HTMLAttributes<HTMLHeadingElement> {
  /** Heading level to render. Pick it from the document outline, not the look. */
  as?: 'h2' | 'h3';
  /** Section number shown before the label, e.g. "01". */
  index: string;
  children: React.ReactNode;
}

export const SectionHeading: React.FC<SectionHeadingProps> = ({
  as: Tag = 'h2',
  index,
  className = '',
  children,
  ...props
}) => (
  <Tag
    className={`text-[clamp(1.375rem,0.25rem+4.5vw,2.25rem)] font-black uppercase mb-8 flex items-baseline gap-3 sm:gap-4 italic border-l-8 border-amber-300 pl-4 sm:pl-6 ${className}`.trim()}
    {...props}
  >
    <span aria-hidden="true" className="shrink-0 text-black/20 font-mono not-italic text-[0.667em]">
      {index}/
    </span>
    <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
  </Tag>
);
