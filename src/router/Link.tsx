import React from 'react';
import { navigate } from './useRoute';

interface LinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
}

const isPlainLeftClick = (event: React.MouseEvent<HTMLAnchorElement>): boolean =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * A real `<a href>` (crawlable, Cmd/Ctrl+click opens a new tab) that navigates
 * in-app on a plain left click.
 */
export const Link: React.FC<LinkProps> = ({ to, onClick, target, children, ...rest }) => {
  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>): void => {
    onClick?.(event);
    event.stopPropagation();
    if (event.defaultPrevented || !isPlainLeftClick(event) || (target && target !== '_self')) return;
    event.preventDefault();
    navigate(to);
  };

  return (
    <a href={to} target={target} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
};
