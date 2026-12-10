import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import PanelMembersTable from './PanelMembersTable';
import { PANEL_STATUS } from '../hooks/useOrganizationPanel';
import type { PanelMember } from '../services/organizations';

// HUE-03: the "Remover" action of the members table.
const ROWS: PanelMember[] = [
  { user_id: 1, name: 'Ana Pérez', role: 'admin', joined_at: null, is_self: true, monthly_limit: null, spent: '0.00' },
  { user_id: 2, name: 'Luis Mora', role: 'member', joined_at: null, is_self: false, monthly_limit: null, spent: '0.00' },
  { user_id: 3, name: 'Eva Ríos', role: 'admin', joined_at: null, is_self: false, monthly_limit: null, spent: '0.00' },
];

function renderTable(isAdmin: boolean, onRemove?: (member: PanelMember) => void) {
  return render(
    <MemoryRouter>
      <PanelMembersTable
        status={PANEL_STATUS.READY}
        members={ROWS}
        isAdmin={isAdmin}
        onRetry={vi.fn()}
        onRemove={onRemove}
      />
    </MemoryRouter>,
  );
}

const rowOf = (name: string) => within(screen.getByRole('row', { name: new RegExp(name) }));

describe('PanelMembersTable member removal (HUE-03)', () => {
  it('offers "Remover" only on plain members that are not the caller', () => {
    renderTable(true, vi.fn());

    expect(rowOf('Luis Mora').getByRole('button', { name: 'Remover a Luis Mora de la organización' })).toBeInTheDocument();
    expect(rowOf('Ana Pérez').queryByRole('button')).not.toBeInTheDocument();
    expect(rowOf('Eva Ríos').queryByRole('button')).not.toBeInTheDocument();
  });

  it('calls onRemove with the clicked member', async () => {
    const onRemove = vi.fn();
    renderTable(true, onRemove);

    await userEvent.click(screen.getByRole('button', { name: 'Remover a Luis Mora de la organización' }));

    expect(onRemove).toHaveBeenCalledWith(ROWS[1]);
  });

  it('adds an actions column only when the action is available', () => {
    renderTable(true, vi.fn());

    expect(screen.getAllByRole('columnheader')).toHaveLength(4);
  });

  it('a member never sees the action, even if a handler is passed', () => {
    renderTable(false, vi.fn());

    expect(screen.queryByRole('button', { name: /Remover/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(3);
  });
});
