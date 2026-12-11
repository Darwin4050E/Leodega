import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('a new chat whose create response has no participants takes them from the list (no blank page)', async () => {
    const bare = { id: newConversation.id, unread_count: 0 };
    const users = newConversation.users;
    mockCreateConversation.mockResolvedValue({ data: bare });
    mockGetConversations.mockResolvedValue({ data: [{ ...bare, users }] });

    renderWithRoute('/arrendador/mensajes?userId=42');

    await waitFor(() => expect(mockCreateConversation).toHaveBeenCalledWith(42));
    await waitFor(() =>
      expect(screen.getAllByText('Tenant Cliente').length).toBeGreaterThan(0)
    );
    expect(mockGetMessages).toHaveBeenCalledWith(99);
  });

  it('falls back to "Chat" instead of crashing when no participants are known', async () => {
    const bare = { id: newConversation.id, unread_count: 0 };
    mockCreateConversation.mockResolvedValue({ data: bare });
    mockGetConversations.mockResolvedValue({ data: [] });

    renderWithRoute('/arrendador/mensajes?userId=42');

    await waitFor(() => expect(screen.getByText('Chat')).toBeInTheDocument());
  });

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

describe('Mensajes, the manager side of inquiries (HUG-01)', () => {
  const manager = { id: 1, name: 'Marta', lastname: 'Gestora', role: 'landlord' };
  const client = (id: number, name: string) => ({ id, name, lastname: 'Cliente' });
  const answered = {
    id: 21,
    users: [manager, client(61, 'Respondido')],
    unread_count: 0,
    store_room: { id: 7, title: 'Bodega Norte' },
    inquiry_status: 'answered',
    pending_since: null,
  };
  const pendingNew = {
    id: 22,
    users: [manager, client(62, 'Reciente')],
    unread_count: 1,
    store_room: { id: 7, title: 'Bodega Norte' },
    inquiry_status: 'pending',
    pending_since: '2026-12-09 10:00:00',
  };
  const general = {
    id: 23,
    users: [manager, client(63, 'General')],
    unread_count: 0,
    store_room: null,
    inquiry_status: null,
    pending_since: null,
  };
  const pendingOld = {
    id: 24,
    users: [manager, client(64, 'Antiguo')],
    unread_count: 0,
    store_room: { id: 8, title: 'Bodega Sur' },
    inquiry_status: 'pending',
    pending_since: '2026-12-01 10:00:00',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMe.mockResolvedValue({ data: { user: manager } });
    // API order: most recent activity first.
    mockGetConversations.mockResolvedValue({ data: [answered, pendingNew, general, pendingOld] });
    mockGetMessages.mockResolvedValue({ data: { data: [] } });
    mockMarkConversationRead.mockResolvedValue({});
  });

  const rowIds = () =>
    screen.getAllByTestId(/^conversation-/).map((row) => row.getAttribute('data-testid'));

  it('scenario 2: tags each inquiry as pending or answered, not the general chats', async () => {
    renderWithRoute('/arrendador/mensajes');
    await screen.findByText('General Cliente');

    expect(screen.getAllByText('Pendiente')).toHaveLength(2);
    expect(screen.getAllByText('Respondida')).toHaveLength(1);
    expect(screen.getByTestId('conversation-23')).not.toHaveTextContent(/Pendiente|Respondida/);
  });

  it('scenario 3: "Consultas" lists the pending ones first, the longest wait on top', async () => {
    renderWithRoute('/arrendador/mensajes');
    await screen.findByText('General Cliente');

    screen.getByRole('button', { name: /^Consultas/ }).click();

    await waitFor(() => expect(screen.queryByText('General Cliente')).not.toBeInTheDocument());
    expect(rowIds()).toEqual(['conversation-24', 'conversation-22', 'conversation-21']);
    expect(screen.getByRole('status')).toHaveTextContent('2 consultas sin responder');
    expect(screen.getByTestId('conversation-24')).toHaveTextContent(/Esperando hace \d+ días/);
  });

  it('"Todos" keeps the order of the latest activity', async () => {
    renderWithRoute('/arrendador/mensajes');
    await screen.findByText('General Cliente');

    expect(rowIds()).toEqual(['conversation-21', 'conversation-22', 'conversation-23', 'conversation-24']);
  });

  it('shows the pending count on the filter and says when everything is answered', async () => {
    mockGetConversations.mockResolvedValue({ data: [answered, general] });
    renderWithRoute('/arrendador/mensajes');
    await screen.findByText('General Cliente');

    expect(screen.queryByLabelText(/sin responder/)).not.toBeInTheDocument();
    screen.getByRole('button', { name: /^Consultas/ }).click();

    expect(await screen.findByText('Todas las consultas están respondidas.')).toBeInTheDocument();
  });

  it('a reply refreshes the list, so the inquiry turns answered', async () => {
    const { sendMessage } = await import('../services/conversations');
    vi.mocked(sendMessage).mockResolvedValue({} as never);
    renderWithRoute('/arrendador/mensajes?conversationId=24');
    await waitFor(() => expect(mockGetMessages).toHaveBeenCalledWith(24));

    mockGetConversations.mockResolvedValue({
      data: [{ ...pendingOld, inquiry_status: 'answered', pending_since: null }, answered, pendingNew, general],
    });
    const input = screen.getByPlaceholderText(/mensaje/i);
    fireEvent.change(input, { target: { value: 'Sí, tiene acceso para camiones.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));

    await waitFor(() => expect(sendMessage).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId('conversation-24')).toHaveTextContent('Respondida'));
  });

  it('uses the manager wording for an empty inquiry list', async () => {
    mockGetConversations.mockResolvedValue({ data: [general] });
    renderWithRoute('/arrendador/mensajes');
    await screen.findByText('General Cliente');

    screen.getByRole('button', { name: /^Consultas/ }).click();

    expect(await screen.findByText('Aún no recibes consultas sobre tus bodegas.')).toBeInTheDocument();
  });
});

describe('Mensajes, the chat of a reservation (HUC-06 / HUG-03)', () => {
  const client = { id: 1, name: 'Ana', lastname: 'Torres', role: 'tenant' };
  const manager = { id: 9, name: 'Marta', lastname: 'Gestora' };
  const reservationChat = (overrides = {}) => ({
    id: 31,
    users: [client, manager],
    unread_count: 0,
    store_room: null,
    inquiry_status: null,
    pending_since: null,
    reservation_chat: {
      reservation_id: 5,
      store_room_title: 'Bodega Norte',
      start_date: '2026-12-01',
      end_date: '2026-12-31',
      chat_open: true,
      closed_message: null,
      ...overrides,
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMe.mockResolvedValue({ data: { user: client } });
    mockGetMessages.mockResolvedValue({
      data: { data: [{ id: 1, body: 'Puedes pasar desde las 8:00.', sender_id: 9, created_at: '2026-12-10T13:00:00Z', sender: manager }] },
    });
    mockMarkConversationRead.mockResolvedValue({});
  });

  it('S1: labels the thread with its reservation and lets the client write', async () => {
    mockGetConversations.mockResolvedValue({ data: [reservationChat()] });
    renderWithRoute('/arrendatario/mensajes?conversationId=31');

    await waitFor(() => expect(mockGetMessages).toHaveBeenCalledWith(31));
    // S3: opening the thread marks the manager's message as read.
    expect(mockMarkConversationRead).toHaveBeenCalledWith(31);
    expect((await screen.findAllByText('Reserva: Bodega Norte')).length).toBeGreaterThan(0);
    expect(await screen.findByText('Puedes pasar desde las 8:00.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Mensaje' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Enviar mensaje' })).toBeEnabled();
  });

  it('S2: outside the active period the history stays and the field is disabled with the ERS text', async () => {
    mockGetConversations.mockResolvedValue({
      data: [reservationChat({ chat_open: false, closed_message: 'El chat solo está disponible durante el período activo de la reserva' })],
    });
    renderWithRoute('/arrendatario/mensajes?conversationId=31');

    expect(await screen.findByText('Puedes pasar desde las 8:00.')).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent(
      'El chat solo está disponible durante el período activo de la reserva'
    );
    expect(screen.getByRole('textbox', { name: 'Mensaje' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Enviar mensaje' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Adjuntar archivo' })).toBeDisabled();
  });

  it('turns read-only when the server refuses a message because the period just ended', async () => {
    const { sendMessage } = await import('../services/conversations');
    vi.mocked(sendMessage).mockRejectedValue({
      response: { status: 422, data: { message: 'El chat solo está disponible durante el período activo de la reserva' } },
    });
    mockGetConversations.mockResolvedValue({ data: [reservationChat()] });
    renderWithRoute('/arrendatario/mensajes?conversationId=31');
    await waitFor(() => expect(mockGetMessages).toHaveBeenCalledWith(31));

    mockGetConversations.mockResolvedValue({
      data: [reservationChat({ chat_open: false, closed_message: 'El chat solo está disponible durante el período activo de la reserva' })],
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Mensaje' }), { target: { value: 'Hola' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));

    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Mensaje' })).toBeDisabled());
    expect(screen.getByRole('status')).toHaveTextContent('El chat solo está disponible');
  });

  it('shows a send error on a general chat without disabling it', async () => {
    const { sendMessage } = await import('../services/conversations');
    vi.mocked(sendMessage).mockRejectedValue({ response: { status: 500, data: {} } });
    mockGetConversations.mockResolvedValue({
      data: [{ id: 40, users: [client, manager], unread_count: 0, store_room: null, reservation_chat: null }],
    });
    renderWithRoute('/arrendatario/mensajes?conversationId=40');
    await waitFor(() => expect(mockGetMessages).toHaveBeenCalledWith(40));

    fireEvent.change(screen.getByRole('textbox', { name: 'Mensaje' }), { target: { value: 'Hola' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos enviar tu mensaje. Inténtalo de nuevo.');
    expect(screen.getByRole('textbox', { name: 'Mensaje' })).toBeEnabled();
  });
});

describe('Mensajes, an inquiry that became the reservation chat', () => {
  const manager = { id: 1, name: 'Marta', lastname: 'Gestora', role: 'landlord' };
  const booked = {
    id: 50,
    users: [manager, { id: 70, name: 'Ana', lastname: 'Torres' }],
    unread_count: 0,
    store_room: { id: 7, title: 'Bodega Norte' },
    inquiry_status: null,
    pending_since: null,
    reservation_chat: {
      reservation_id: 5,
      store_room_title: 'Bodega Norte',
      start_date: '2026-12-01',
      end_date: '2026-12-31',
      chat_open: true,
      closed_message: null,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMe.mockResolvedValue({ data: { user: manager } });
    mockGetConversations.mockResolvedValue({ data: [booked] });
    mockGetMessages.mockResolvedValue({ data: { data: [] } });
    mockMarkConversationRead.mockResolvedValue({});
  });

  it('is labeled as the reservation, without an inquiry badge, and leaves "Consultas"', async () => {
    renderWithRoute('/arrendador/mensajes');

    expect(await screen.findByText('Reserva: Bodega Norte')).toBeInTheDocument();
    expect(screen.queryByText('Consulta: Bodega Norte')).not.toBeInTheDocument();
    expect(screen.queryByText(/Pendiente|Respondida/)).not.toBeInTheDocument();

    screen.getByRole('button', { name: /^Consultas/ }).click();

    expect(await screen.findByText('Aún no recibes consultas sobre tus bodegas.')).toBeInTheDocument();
  });
});
