import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const mockGetReport = vi.hoisted(() => vi.fn());
vi.mock('../services/reports', () => ({ getReport: mockGetReport }));

import SolicitudNueva from './SolicitudNueva';

const solicitud = { id: 7, nombre: 'Juan', tipo: 'Daño', fecha: '2026-01-01', estado: 'Pendiente', direccion: 'Calle 1' };

describe('SolicitudNueva', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetReport.mockResolvedValue({ data: { report: { evidences: [] } } });
  });

  it('shows the actions without the internal note about the module name', async () => {
    render(<SolicitudNueva solicitud={solicitud as never} onVolver={vi.fn()} onRevisarResponder={vi.fn()} />);

    expect(await screen.findByRole('button', { name: 'Revisar y Resolver' })).toBeInTheDocument();
    expect(screen.queryByText(/Este módulo se llama/)).not.toBeInTheDocument();
  });
});
