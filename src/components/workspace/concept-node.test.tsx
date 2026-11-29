import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { NodeProps } from '@xyflow/react';

import { ConceptNode, type ConceptFlowNode } from './concept-node';

vi.mock('@xyflow/react', () => ({
  Position: { Top: 'top', Right: 'right', Bottom: 'bottom', Left: 'left' },
  Handle: ({ id }: { id: string }) => <div data-testid={id} />,
}));

afterEach(cleanup);

function renderConcept(onActivate: () => void) {
  const data: ConceptFlowNode['data'] = {
    label: 'Quantum Mechanics',
    summary: 'How the smallest systems behave.',
    pillar: 'Foundations',
    difficulty: 3,
    stream: 'science',
    kind: 'topic',
    isActive: false,
    isRecommended: true,
    badgeLabel: 'Top Pick',
    recommendationReason: 'Builds directly on what you are viewing',
    familiarity: 'unseen',
    onActivate,
  };
  render(<ConceptNode {...({ data } as unknown as NodeProps<ConceptFlowNode>)} />);
  return screen.getByRole('button', { name: /Quantum Mechanics/ });
}

describe('ConceptNode keyboard accessibility', () => {
  it('renders a labelled semantic button that activates with Enter and Space', async () => {
    const user = userEvent.setup();
    const onActivate = vi.fn();
    const button = renderConcept(onActivate);

    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('aria-label')).toContain('Press Enter or Space to open');

    await user.tab();
    expect(document.activeElement).toBe(button);

    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it('exposes a keyboard-focusable badge and portals the recommendation tooltip', async () => {
    const user = userEvent.setup();
    renderConcept(vi.fn());

    const badge = screen.getByRole('button', {
      name: 'Top Pick: Builds directly on what you are viewing',
    });
    expect(badge.tagName).toBe('BUTTON');

    await user.click(badge);
    expect(document.activeElement).toBe(badge);

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.textContent).toBe('Builds directly on what you are viewing');
    expect(tooltip.parentElement).toBe(document.body);
  });
});
