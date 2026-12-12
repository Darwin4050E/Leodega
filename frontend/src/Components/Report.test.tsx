import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mockCreateReport = vi.hoisted(() => vi.fn());
const mockGetTenantReservations = vi.hoisted(() => vi.fn());

vi.mock('../services/reports', () => ({ createReport: mockCreateReport }));
vi.mock('../services/reservations', () => ({ getTenantReservations: mockGetTenantReservations }));

import Report from './Report';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/reportIncident/:id" element={<Report />} />
      </Routes>
    </MemoryRouter>
  );
}

const fill = (description = 'Entra agua por el techo cuando llueve y mojó mis cajas.') => {
  fireEvent.change(screen.getByLabelText('Tipo de incidente *'), { target: { value: 'Infraestructura' } });
  fireEvent.change(screen.getByLabelText('Título del incidente *'), { target: { value: 'Filtración de agua' } });
  fireEvent.change(screen.getByLabelText('Descripción detallada *'), { target: { value: description } });
};

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));

const sentFormData = (): FormData => mockCreateReport.mock.calls[0][0] as FormData;

describe('Report (HUC-08)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('S1: sends the reservation from "Mis reservas" and shows the case number', async () => {
    mockCreateReport.mockResolvedValue({
      data: {
        message: 'Tu reporte fue enviado. Te notificaremos sobre su resolución.',
        case_number: 'REP-000012',
        report: { id: 12 },
      },
    });
    renderAt('/reportIncident/3?reserva=8');

    fill();
    submit();

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Tu reporte fue enviado. Te notificaremos sobre su resolución.'
    );
    expect(screen.getByText('Número de caso: REP-000012')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver mis reportes' })).toHaveAttribute('href', '/arrendatario/reportes');
    expect(sentFormData().get('reservation_id')).toBe('8');
    expect(sentFormData().get('store_id')).toBeNull();
    // It never had to look the reservations up.
    expect(mockGetTenantReservations).not.toHaveBeenCalled();
  });

  it('S3: a missing or short description is blocked, marked and never sent', async () => {
    renderAt('/reportIncident/3?reserva=8');

    fill('Gotea el techo');
    submit();

    const description = screen.getByLabelText('Descripción detallada *');
    expect(await screen.findByText(
      'La descripción del problema es obligatoria y debe tener al menos 20 caracteres'
    )).toBeInTheDocument();
    expect(description).toHaveAttribute('aria-invalid', 'true');
    expect(description.className).toContain('border-red-500');
    expect(mockCreateReport).not.toHaveBeenCalled();
  });

  it('marks every empty required field', async () => {
    renderAt('/reportIncident/3?reserva=8');

    submit();

    expect(await screen.findByText('Selecciona el tipo de problema.')).toBeInTheDocument();
    expect(screen.getByText('Escribe un título para el reporte.')).toBeInTheDocument();
    expect(mockCreateReport).not.toHaveBeenCalled();
  });

  it('from the warehouse page with one reservation, uses it without asking', async () => {
    mockGetTenantReservations.mockResolvedValue({
      data: [
        { id: 5, status: 'confirmed', store_room_id: 3, start_date: '2026-12-01', end_date: '2026-12-20' },
        { id: 6, status: 'canceled', store_room_id: 3, start_date: '2026-12-01', end_date: '2026-12-20' },
        { id: 7, status: 'confirmed', store_room_id: 99, start_date: '2026-12-01', end_date: '2026-12-20' },
      ],
    });
    mockCreateReport.mockResolvedValue({ data: { message: 'ok', case_number: 'REP-000001', report: { id: 1 } } });
    renderAt('/reportIncident/3');

    await screen.findByLabelText('Tipo de incidente *');
    expect(screen.queryByLabelText('Reserva *')).not.toBeInTheDocument();
    fill();
    submit();

    await waitFor(() => expect(mockCreateReport).toHaveBeenCalled());
    expect(sentFormData().get('reservation_id')).toBe('5');
  });

  it('from the warehouse page with several reservations, asks which one', async () => {
    mockGetTenantReservations.mockResolvedValue({
      data: [
        { id: 5, status: 'confirmed', store_room_id: 3, start_date: '2026-10-01', end_date: '2026-10-20' },
        { id: 9, status: 'confirmed', store_room_id: 3, start_date: '2026-12-01 00:00:00', end_date: '2026-12-20 00:00:00' },
      ],
    });
    mockCreateReport.mockResolvedValue({ data: { message: 'ok', case_number: 'REP-000002', report: { id: 2 } } });
    renderAt('/reportIncident/3');

    const select = await screen.findByLabelText('Reserva *');
    fill();
    submit();
    expect(await screen.findByText('Elige la reserva sobre la que quieres reportar.')).toBeInTheDocument();
    expect(mockCreateReport).not.toHaveBeenCalled();

    fireEvent.change(select, { target: { value: '9' } });
    submit();

    await waitFor(() => expect(mockCreateReport).toHaveBeenCalled());
    expect(sentFormData().get('reservation_id')).toBe('9');
  });

  it('without a reportable reservation of that warehouse, explains it and shows no form', async () => {
    mockGetTenantReservations.mockResolvedValue({
      data: [{ id: 6, status: 'pending', store_room_id: 3, start_date: '2026-12-01', end_date: '2026-12-20' }],
    });
    renderAt('/reportIncident/3');

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo puedes reportar una bodega que tengas reservada');
    expect(screen.queryByRole('button', { name: 'Enviar reporte' })).not.toBeInTheDocument();
  });

  it('shows the server field message and keeps the form', async () => {
    mockCreateReport.mockRejectedValue({
      response: {
        status: 422,
        data: {
          message: 'invalid',
          errors: { description: ['La descripción del problema es obligatoria y debe tener al menos 20 caracteres'] },
        },
      },
    });
    renderAt('/reportIncident/3?reserva=8');

    fill();
    submit();

    expect(await screen.findByText(
      'La descripción del problema es obligatoria y debe tener al menos 20 caracteres'
    )).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar reporte' })).toBeInTheDocument();
  });

  it('shows the server message when the reservation cannot be reported', async () => {
    mockCreateReport.mockRejectedValue({
      response: { status: 422, data: { message: 'Solo puedes reportar una reserva activa o finalizada.' } },
    });
    renderAt('/reportIncident/3?reserva=8');

    fill();
    submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo puedes reportar una reserva activa o finalizada.');
  });
});
