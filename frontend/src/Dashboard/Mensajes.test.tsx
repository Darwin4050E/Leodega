import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import React from 'react';

const mockGetMe = vi.hoisted(() => vi.fn());
const mockGetConversations = vi.hoisted(() => vi.fn());
const mockGetMessages = vi.hoisted(() => vi.fn());
const mockMarkConversationRead = vi.hoisted(() => vi.fn());
const mockCreateConversation = vi.hoisted(() => vi.fn());
const mockGetUsers = vi.hoisted(() => vi.fn());

vi.mock('../services/conversations', () => ({
  getMe: mockGetMe,
  getConversations: mockGetConversations,
  getMessages: mockGetMessages,
  markConversationRead: mockMarkConversationRead,
  sendMessage: vi.fn(),
  createConversation: mockCreateConversation,
}));

vi.mock('../services/users', () => ({
  getUsers: mockGetUsers,
}));

vi.mock('../Components/HeaderTendant', () => ({
  default: () => <div data-testid="header-tendant" />,
}));

import Mensajes from './Mensajes';

// jsdom does not implement scrollIntoView; the component calls it whenever
// the messages list changes, unrelated to the query-param behavior tested here.
Element.prototype.scrollIntoView = vi.fn();

const authUser = { id: 1, name: 'Gestor', lastname: 'Uno' };
const newConversation = {
  id: 99,
  users: [authUser, { id: 42, name: 'Tenant', lastname: 'Cliente' }],
  unread_count: 0,
};

const SearchParamsProbe = () => {
  const [searchParams] = useSearchParams();
  return <div data-testid="search-params-probe">{searchParams.toString()}</div>;
};

function renderWithRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Mensajes />
      <SearchParamsProbe />
    </MemoryRouter>
  );
}

describe('Mensajes header', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMe.mockResolvedValue({ data: { user: authUser } });
    mockGetConversations.mockResolvedValue({ data: [] });
  });

  it('shows the tenant header above a chat that fills the remaining height', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/arrendatario/mensajes']}>
        <Mensajes tenantLayout />
      </MemoryRouter>
    );
    await waitFor(() => expect(mockGetConversations).toHaveBeenCalled());

    expect(screen.getByTestId('header-tendant')).toBeInTheDocument();
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('h-screen');
    expect(wrapper.className).toContain('flex-col');
    expect(wrapper.children[1].className).toContain('min-h-0');
    expect(wrapper.children[1].className).not.toContain('h-screen');
  });

  it('keeps the landlord layout without the tenant header', async () => {
    const { container } = renderWithRoute('/arrendador/mensajes');
    await waitFor(() => expect(mockGetConversations).toHaveBeenCalled());

    expect(screen.queryByTestId('header-tendant')).not.toBeInTheDocument();
    expect((container.firstElementChild as HTMLElement).className).toContain('h-screen');
  });
});

describe('Mensajes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMe.mockResolvedValue({ data: { user: authUser } });
    mockGetConversations.mockResolvedValue({ data: [] });
    mockGetMessages.mockResolvedValue({ data: { data: [] } });
    mockMarkConversationRead.mockResolvedValue({});
    mockCreateConversation.mockResolvedValue({ data: newConversation });
  });

  it('opens the conversation once for a valid numeric userId query param', async () => {
    renderWithRoute('/arrendador/mensajes?userId=42');

    await waitFor(() => expect(mockCreateConversation).toHaveBeenCalledTimes(1));
    expect(mockCreateConversation).toHaveBeenCalledWith(42);
    // The chat header names the other participant (it used to read just "Chat").
    await waitFor(() => expect(screen.getByText('Tenant Cliente')).toBeInTheDocument());
  });

  it('does not call startConversation when userId is missing', async () => {
    renderWithRoute('/arrendador/mensajes');

    await waitFor(() => expect(mockGetConversations).toHaveBeenCalled());
    expect(mockCreateConversation).not.toHaveBeenCalled();
    expect(screen.getByText('Selecciona una conversación')).toBeInTheDocument();
  });

  it.each(['abc', '0', '-5', ''])(
    'does not call startConversation for an invalid userId=%s, and clears the param',
    async (invalid) => {
      renderWithRoute(`/arrendador/mensajes?userId=${invalid}`);

      await waitFor(() => expect(mockGetConversations).toHaveBeenCalled());
      expect(mockCreateConversation).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(screen.getByTestId('search-params-probe')).toHaveTextContent('')
      );
    }
  );

  it('still calls startConversation only once under React StrictMode double-invoke', async () => {
    render(
      <React.StrictMode>
        <MemoryRouter initialEntries={['/arrendador/mensajes?userId=42']}>
          <Mensajes />
        </MemoryRouter>
      </React.StrictMode>
    );

    await waitFor(() => expect(mockCreateConversation).toHaveBeenCalledTimes(1));
  });
});

describe('Mensajes "Mis consultas" (HUC-04)', () => {
  const inquiry = {
    id: 12,
    users: [authUser, { id: 42, name: 'Tenant', lastname: 'Cliente' }],
    unread_count: 1,
    store_room: { id: 7, title: 'Bodega Norte' },
  };
  const general = {
    id: 13,
    users: [authUser, { id: 50, name: 'Otro', lastname: 'Usuario' }],
    unread_count: 0,
    store_room: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMe.mockResolvedValue({ data: { user: authUser } });
    mockGetConversations.mockResolvedValue({ data: [inquiry, general] });
    mockGetMessages.mockResolvedValue({ data: { data: [] } });
    mockMarkConversationRead.mockResolvedValue({});
  });

  it('labels an inquiry thread with its warehouse', async () => {
    renderWithRoute('/arrendatario/mensajes');

    expect(await screen.findByText('Consulta: Bodega Norte')).toBeInTheDocument();
    expect(screen.getByText('Otro Usuario')).toBeInTheDocument();
  });

  it('the "Mis consultas" filter keeps only the inquiry threads', async () => {
    renderWithRoute('/arrendatario/mensajes');
    await screen.findByText('Otro Usuario');

    screen.getByRole('button', { name: 'Mis consultas' }).click();

    await waitFor(() => expect(screen.queryByText('Otro Usuario')).not.toBeInTheDocument());
    expect(screen.getByText('Consulta: Bodega Norte')).toBeInTheDocument();
  });

  it('the /arrendatario/consultas entry starts on the inquiries', async () => {
    render(
      <MemoryRouter initialEntries={['/arrendatario/consultas']}>
        <Mensajes inquiriesOnly />
      </MemoryRouter>
    );

    expect(await screen.findByText('Consulta: Bodega Norte')).toBeInTheDocument();
    expect(screen.queryByText('Otro Usuario')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mis consultas' })).toBeInTheDocument();
  });

  it('shows an empty state when there are no inquiries', async () => {
    mockGetConversations.mockResolvedValue({ data: [general] });
    render(
      <MemoryRouter initialEntries={['/arrendatario/consultas']}>
        <Mensajes inquiriesOnly />
      </MemoryRouter>
    );

    expect(await screen.findByText('Aún no has hecho consultas sobre bodegas.')).toBeInTheDocument();
  });

  it('?conversationId opens that thread with the warehouse in its header and clears the param', async () => {
    renderWithRoute('/arrendatario/consultas?conversationId=12');

    await waitFor(() => expect(mockGetMessages).toHaveBeenCalledWith(12));
    expect(mockMarkConversationRead).toHaveBeenCalledWith(12);
    expect(await screen.findByRole('button', { name: 'Ver bodega' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('search-params-probe')).toHaveTextContent(''));
  });
});
