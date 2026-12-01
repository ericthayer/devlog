import React from 'react';

/**
 * Post title typography.
 *
 * Brutalist weight and tight tracking, but set in the author's own case
 * (no forced uppercase or synthetic italic), sized fluidly with a capped
 * maximum, and balanced across lines so long titles stay readable.
 *
 * - `display`: the article page headline.
 * - `card`: the title on a timeline card (clamped to two lines).
 */
export type PostTitleVariant = 'display' | 'card';

export interface PostTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  /** Heading level to render. Pick it from the document outline, not the look. */
  as?: 'h1' | 'h2' | 'h3';
  variant?: PostTitleVariant;
  children: React.ReactNode;
}

const variantStyles: Record<PostTitleVariant, string> = {
  // 36px on phones, growing to a 72px cap (was 96px, all caps, faux italic).
  display:
    'text-[clamp(2.25rem,1rem+4.5vw,4.5rem)] leading-[1.05] tracking-[-0.03em] max-w-[24ch] mb-12',
  // 24px to 30px, two-line clamp kept from the original card.
  card:
    'text-[clamp(1.5rem,1.2rem+0.8vw,1.875rem)] leading-[1.1] tracking-[-0.02em] mb-6 line-clamp-2',
};

export const PostTitle: React.FC<PostTitleProps> = ({
  as: Tag = 'h1',
  variant = 'display',
  className = '',
  children,
  ...props
}) => (
  <Tag
    className={`font-black text-balance break-words ${variantStyles[variant]} ${className}`.trim()}
    {...props}
  >
    {children}
  </Tag>
);
