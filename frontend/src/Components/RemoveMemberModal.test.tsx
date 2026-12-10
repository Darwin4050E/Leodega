import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockRemove = vi.hoisted(() => vi.fn());

vi.mock('../services/organizations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/organizations')>()),
  removeOrganizationMember: mockRemove,
}));

import RemoveMemberModal from './RemoveMemberModal';
import type { PanelMember } from '../services/organizations';

const MEMBER: PanelMember = { user_id: 2, name: 'Luis Mora', role: 'member', joined_at: null, is_self: false };

function renderModal() {
  const onClose = vi.fn();
  const onRemoved = vi.fn();
  render(<RemoveMemberModal organizationId={5} member={MEMBER} onClose={onClose} onRemoved={onRemoved} />);
  return { onClose, onRemoved };
}

describe('RemoveMemberModal (HUE-03)', () => {
  beforeEach(() => {
    mockRemove.mockReset();
  });

  it('names the member and explains that the reservations are kept', () => {
    renderModal();

    expect(screen.getByRole('dialog', { name: 'Remover miembro' })).toBeInTheDocument();
    expect(screen.getByText(/Luis Mora perderá el acceso a la organización/)).toBeInTheDocument();
    expect(screen.getByText(/se conservan en el historial/)).toBeInTheDocument();
  });

  it('sends the reason and reports the removed member', async () => {
    mockRemove.mockResolvedValue({ data: { message: 'ok' } });
    const { onRemoved } = renderModal();

    await userEvent.type(screen.getByLabelText('Motivo (opcional)'), 'Fin de contrato');
    await userEvent.click(screen.getByRole('button', { name: 'Remover' }));

    expect(mockRemove).toHaveBeenCalledWith(5, 2, 'Fin de contrato');
    expect(onRemoved).toHaveBeenCalledWith(MEMBER);
  });

  it('shows the server message and stays open when the removal fails', async () => {
    mockRemove.mockRejectedValue({
      response: { status: 422, data: { message: 'No puedes remover a un administrador de la organización' } },
    });
    const { onRemoved } = renderModal();

    await userEvent.click(screen.getByRole('button', { name: 'Remover' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No puedes remover a un administrador de la organización');
    expect(onRemoved).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Remover' })).toBeEnabled();
  });

  it('falls back to a generic error without a server message', async () => {
    mockRemove.mockRejectedValue(new Error('network'));
    renderModal();

    await userEvent.click(screen.getByRole('button', { name: 'Remover' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos remover al miembro. Inténtalo de nuevo.');
  });

  it('cancel closes without calling the server', async () => {
    const { onClose } = renderModal();

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(onClose).toHaveBeenCalled();
    expect(mockRemove).not.toHaveBeenCalled();
  });
});
