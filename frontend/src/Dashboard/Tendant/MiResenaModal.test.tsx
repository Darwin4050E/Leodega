import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import MiResenaModal from './MiResenaModal';
import type { TenantReservation } from '../../services/reservations';

const reservation = {
  id: 5,
  status: 'confirmed',
  start_date: '2026-01-01',
  end_date: '2026-02-01',
  store_room_id: 9,
  total_mount: '100.00',
  can_be_cancelled: false,
  store_rooms: { id: 9, title: 'Bodega Norte' },
} as TenantReservation;

const review = { id: 3, stars: 4, comment: 'Muy buena bodega, el gestor respondió rápido.', created_at: '2026-02-03T10:00:00Z' };

describe('MiResenaModal (HUC-09 S3)', () => {
  it('shows the sent review read-only, with no way to edit it', () => {
    render(<MiResenaModal reservation={reservation} review={review} onClose={vi.fn()} />);

    expect(screen.getByRole('dialog', { name: 'Mi reseña' })).toBeInTheDocument();
    expect(screen.getByText('Bodega Norte')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '4 de 5 estrellas' })).toBeInTheDocument();
    expect(screen.getByText('Muy buena bodega, el gestor respondió rápido.')).toBeInTheDocument();
    expect(screen.getByText(/Las reseñas no se pueden modificar/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Publicar/ })).not.toBeInTheDocument();
  });

  it('closes', () => {
    const onClose = vi.fn();
    render(<MiResenaModal reservation={reservation} review={review} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    expect(onClose).toHaveBeenCalled();
  });
});
