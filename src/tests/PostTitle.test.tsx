import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PostTitle } from '../components/PostTitle/PostTitle';

describe('PostTitle', () => {
  it('renders an h1 display title by default', () => {
    render(<PostTitle>Readable Title</PostTitle>);
    const heading = screen.getByRole('heading', { level: 1, name: 'Readable Title' });
    expect(heading).toHaveClass('text-balance');
  });

  it('does not force uppercase or italic', () => {
    render(<PostTitle>Case Kept</PostTitle>);
    const heading = screen.getByRole('heading', { name: 'Case Kept' });
    expect(heading).not.toHaveClass('uppercase');
    expect(heading).not.toHaveClass('italic');
  });

  it('renders the card variant at the requested level with extra classes', () => {
    render(<PostTitle as="h3" variant="card" className="group-hover:underline">Card</PostTitle>);
    const heading = screen.getByRole('heading', { level: 3, name: 'Card' });
    expect(heading).toHaveClass('line-clamp-2');
    expect(heading).toHaveClass('group-hover:underline');
  });
});
