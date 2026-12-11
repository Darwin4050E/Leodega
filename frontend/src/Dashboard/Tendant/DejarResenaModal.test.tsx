import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockRateReservation = vi.hoisted(() => vi.fn());

vi.mock('../../services/ratings', () => ({
  rateReservation: mockRateReservation,
  REVIEW_COMMENT_MIN: 10,
  REVIEW_COMMENT_MAX: 255,
}));

import DejarResenaModal from './DejarResenaModal';
import type { TenantReservation } from '../../services/reservations';

const reservation = {
  id: 5,
  status: 'confirmed',
  start_date: '2026-01-01',
  end_date: '2026-02-01',
  store_room_id: 9,
  total_mount: '100.00',
  can_be_cancelled: false,
  photo_url: null,
  store_rooms: { id: 9, title: 'Bodega Norte' },
} as TenantReservation;

function setup() {
  const onClose = vi.fn();
  const onReviewed = vi.fn();
  render(<DejarResenaModal reservation={reservation} onClose={onClose} onReviewed={onReviewed} />);
  return { onClose, onReviewed };
}

const submit = () => screen.getByRole('button', { name: 'Publicar reseña' });
const comment = () => screen.getByLabelText('Tu reseña');

describe('DejarResenaModal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks for stars and a comment of 10+ characters before enabling submit (HUC-09 S1)', () => {
    setup();

    expect(screen.getByText('¿Cómo fue tu experiencia?')).toBeInTheDocument();
    expect(submit()).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '4 estrellas' }));
    expect(submit()).toBeDisabled();

    fireEvent.change(comment(), { target: { value: 'Muy buena' } }); // 9 characters
    expect(submit()).toBeDisabled();
    expect(comment()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Mínimo 10 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('9/255')).toBeInTheDocument();

    fireEvent.change(comment(), { target: { value: 'Muy buena bodega' } });
    expect(submit()).toBeEnabled();
    expect(comment()).toHaveAttribute('aria-invalid', 'false');
  });

  it('spaces do not count toward the minimum', () => {
    setup();

    fireEvent.click(screen.getByRole('button', { name: '5 estrellas' }));
    fireEvent.change(comment(), { target: { value: '   Genial    ' } });

    expect(submit()).toBeDisabled();
  });

  it('posts the reservation it rates and reports success', async () => {
    mockRateReservation.mockResolvedValue({ data: {} });
    const { onReviewed } = setup();

    fireEvent.click(screen.getByRole('button', { name: '4 estrellas' }));
    fireEvent.change(comment(), { target: { value: '  Muy buena bodega  ' } });
    fireEvent.click(submit());

    await waitFor(() => expect(onReviewed).toHaveBeenCalledTimes(1));
    expect(mockRateReservation).toHaveBeenCalledWith({ reservation_id: 5, stars: 4, comment: 'Muy buena bodega' });
  });

  it('explains a duplicate review (409) and stays open (HUC-09 S3)', async () => {
    mockRateReservation.mockRejectedValue({ response: { status: 409, data: { message: 'Ya calificaste esta reserva' } } });
    const { onReviewed } = setup();

    fireEvent.click(screen.getByRole('button', { name: '5 estrellas' }));
    fireEvent.change(comment(), { target: { value: 'Genial, todo perfecto' } });
    fireEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya calificaste esta reserva');
    expect(onReviewed).not.toHaveBeenCalled();
  });

  it('shows the field message of a validation error', async () => {
    mockRateReservation.mockRejectedValue({
      response: {
        status: 422,
        data: { message: 'invalid', errors: { comment: ['Escribe un comentario de al menos 10 caracteres.'] } },
      },
    });
    setup();

    fireEvent.click(screen.getByRole('button', { name: '5 estrellas' }));
    fireEvent.change(comment(), { target: { value: 'Genial, todo perfecto' } });
    fireEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('Escribe un comentario de al menos 10 caracteres.');
  });

  it('shows the not-finished message when the server refuses it (HUC-09 S2)', async () => {
    mockRateReservation.mockRejectedValue({
      response: {
        status: 422,
        data: { message: 'Solo puedes calificar una bodega una vez finalizado tu período de alquiler.' },
      },
    });
    setup();

    fireEvent.click(screen.getByRole('button', { name: '5 estrellas' }));
    fireEvent.change(comment(), { target: { value: 'Genial, todo perfecto' } });
    fireEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Solo puedes calificar una bodega una vez finalizado tu período de alquiler.'
    );
  });

  it('Cancelar closes without posting', () => {
    const { onClose } = setup();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(onClose).toHaveBeenCalled();
    expect(mockRateReservation).not.toHaveBeenCalled();
  });
});
