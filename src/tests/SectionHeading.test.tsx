import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SectionHeading } from '../components/SectionHeading/SectionHeading';

describe('SectionHeading', () => {
  it('renders an h2 named by its label, with the number hidden from screen readers', () => {
    render(<SectionHeading index="01">The_Challenge</SectionHeading>);
    const heading = screen.getByRole('heading', { level: 2, name: 'The_Challenge' });
    expect(heading).toBeInTheDocument();
    expect(screen.getByText('01/')).toHaveAttribute('aria-hidden', 'true');
  });

  it('lets the label shrink and wrap so it cannot overflow a phone screen', () => {
    render(<SectionHeading index="02">Strategy_Execution</SectionHeading>);
    const label = screen.getByText('Strategy_Execution');
    expect(label).toHaveClass('min-w-0', '[overflow-wrap:anywhere]');
  });
});
